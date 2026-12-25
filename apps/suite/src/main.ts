/**
 * El laboratorio vacío: aquí se unen render, sonido y mandos : )
 *
 * La física vive en `vessel.ts`; este archivo solo la mira, la suena y la ajusta.
 */
import { createKnob, createReadout, createSwitch } from '@placa/controls';
import { createRng, FixedStepper } from '@placa/core';
import {
  AutoQuality,
  createStage,
  FrameMeter,
  isDark,
  PALETTES,
  QUALITY,
  QUALITY_LEVELS,
  QUALITY_NAMES,
  readGpu,
  type QualityChoice,
  type QualityLevel,
} from '@placa/render';
import { createSoundEngine, noteFrequency } from '@placa/sound';
import { SphereGeometry } from 'three';
import { FlashLimiter } from './flash.js';
import './style.css';
import { Vessel, type Surface } from './vessel.js';

const byId = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const canvas = byId<HTMLCanvasElement>('view');
const narrow = matchMedia('(max-width: 760px)');
const stage = createStage({ canvas, orbit: { distance: 11.5, polar: 1.05 } });
const sound = createSoundEngine();

// ── Modelo y cuerpos ──────────────────────────────────────────────────────────
const vessel = new Vessel(createRng(7));
const stepper = new FixedStepper(1 / 240);

const core = stage.createBody({
  geometry: new SphereGeometry(vessel.core, 64, 40),
  shell: { trabeculae: 1.7 },
  layers: [0.72, 0.5, 0.32],
});
const bodies = vessel.balls.map(({ radius }) =>
  stage.createBody({
    geometry: new SphereGeometry(radius, 40, 26),
    layers: [0.7, 0.48, 0.3],
  }),
);
const trails = bodies.map(() => stage.createTrail({ seconds: 6, points: 240 }));
const dust = stage.createParticles({ inner: 1.5, outer: 4.6 });
stage.add(dust, ...trails, core, ...bodies);
stage.setAttractors([
  { at: core, radius: vessel.core, depth: 2.4 },
  ...vessel.balls.map(({ radius }, i) => ({ at: bodies[i], radius, depth: 0.5 + 1.4 * radius })),
]);

// ── Contactos: nota y tinte en el mismo cuadro ────────────────────────────────
let time = 0;
let tinted = 0;
let dye = 0;
const flashes = new FlashLimiter();
let contacts = 0;
const lastNote = vessel.balls.map(() => -1);
/** Las esferas chicas suenan más agudas. */
const degrees = vessel.balls.map(({ radius }) => Math.round((0.46 - radius) * 30));

vessel.onContact = (ball: number, surface: Surface, speed: number) => {
  contacts += 1;
  if (time - lastNote[ball] > 0.08) {
    lastNote[ball] = time;
    sound.strike({
      frequency: noteFrequency('pentatonic', degrees[ball] + (surface === 'core' ? -5 : 0), 330),
      velocity: Math.min(1, speed / 3),
      brightness: surface === 'ball' ? 0.75 : 0.4,
      decay: surface === 'core' ? 1.8 : 1,
    });
  }
  // Un solo tinte a la vez, y el límite de destellos se mide con el reloj real : )
  if (speed > 0.5 && flashes.allow(performance.now() / 1000)) {
    tinted = ball;
    dye = 1;
  }
};

function advance(dt: number): void {
  stepper.advance(dt, (h) => {
    time += h;
    vessel.step(h);
  });
  vessel.balls.forEach(({ position }, i) => {
    bodies[i].position.set(...position);
    trails[i].push(bodies[i].position, dt);
    bodies[i].setDye(i === tinted ? dye : 0);
  });
  dye *= Math.exp(-3 * dt);
  core.rotation.y = time * 0.1;
  dust.time = time;
}

// Abre ya en movimiento, con las estelas dibujadas.
for (let i = 0; i < 360; i++) advance(1 / 60);
contacts = 0;

// ── Calidad ───────────────────────────────────────────────────────────────────
const gpu = readGpu(stage.renderer.getContext());
// Probar ultra en una integrada solo daría unos segundos a tirones: no se intenta.
const ceiling: QualityLevel = gpu.kind === 'integrated' ? 'high' : 'ultra';
const requested = new URLSearchParams(location.search).get('quality');
let choice: QualityChoice = QUALITY_LEVELS.includes(requested as QualityLevel)
  ? (requested as QualityLevel)
  : 'auto';
let level: QualityLevel = choice === 'auto' ? 'medium' : choice;
let auto = new AutoQuality(level, ceiling);
const meter = new FrameMeter();
let fps = 0;
const history: QualityLevel[] = [];
let trailSeconds = 2.5;

function applyTrails(): void {
  for (const trail of trails) trail.setVisibleSeconds(trailSeconds * QUALITY[level].trail);
}

function applyQuality(next: QualityLevel): void {
  level = next;
  history.push(next);
  const settings = QUALITY[next];
  stage.setQuality(settings);
  dust.grains = settings.particles;
  core.setLayers(settings.layers);
  for (const body of bodies) body.setLayers(settings.layers);
  applyTrails();
}

// ── Mandos ────────────────────────────────────────────────────────────────────
const pull = createKnob({
  label: 'Atracción',
  min: 0.1,
  max: 2.5,
  step: 0.1,
  value: vessel.pull,
  unit: '1/s²',
  onChange: (value) => (vessel.pull = value),
});
let rate = 1;
const speed = createKnob({
  label: 'Tiempo',
  min: 0.2,
  max: 2,
  step: 0.1,
  value: rate,
  unit: '×',
  onChange: (value) => (rate = value),
});
const trail = createKnob({
  label: 'Estela',
  min: 0.5,
  max: 6,
  step: 0.5,
  value: trailSeconds,
  unit: 's',
  onChange: (value) => {
    trailSeconds = value;
    applyTrails();
  },
});
byId('knobs').append(pull.element, speed.element, trail.element);

// Quien pide menos movimiento decide cuándo empieza : )
let paused = stage.reducedMotion;
const pause = createSwitch({ label: 'Pausa', value: paused, onChange: (on) => (paused = on) });
const setPaused = (next: boolean): void => {
  paused = next;
  pause.set(next);
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
reduced.addEventListener('change', () => reduced.matches && setPaused(true));

const invert = createSwitch({
  label: 'Invertir',
  value: false,
  onChange: (on) => {
    stage.setInverted(on);
    paint();
  },
});
byId('switches').append(pause.element, invert.element);

/** El texto y los mandos siguen a la placa. */
function paint(): void {
  const { background, text, dye: vivid } = stage.palette;
  const { style } = document.documentElement;
  style.setProperty('--placa-bg', background);
  style.setProperty('--placa-ink', text);
  style.setProperty('--placa-dye', vivid);
  // Las barras de desplazamiento y la lista de calidad también cambian de lado : )
  style.colorScheme = isDark(stage.palette) ? 'dark' : 'light';
}

for (const palette of Object.values(PALETTES)) {
  const label = document.createElement('label');
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'plate';
  radio.checked = palette === stage.palette;
  radio.addEventListener('change', () => {
    stage.setPalette(palette);
    paint();
  });
  label.append(radio, palette.name);
  byId('plates').append(label);
}
paint();

const select = byId<HTMLSelectElement>('quality');
for (const [value, name] of Object.entries(QUALITY_NAMES)) select.add(new Option(name, value));
select.value = choice;
select.addEventListener('change', () => {
  choice = select.value as QualityChoice;
  if (choice === 'auto') {
    auto = new AutoQuality(level, ceiling);
    // Si venía de un nivel sobre el techo, se baja ya, sin esperar a medir : )
    if (auto.level !== level) applyQuality(auto.level);
    else report();
  } else applyQuality(choice);
  meter.reset();
});

const fpsReadout = createReadout({ label: 'Cuadros/s', format: (v) => v.toFixed(0) });
const hitsReadout = createReadout({ label: 'Contactos', format: (v) => v.toFixed(0) });
const energyReadout = createReadout({ label: 'Energía', unit: 'J' });
byId('readouts').append(fpsReadout.element, hitsReadout.element, energyReadout.element);

// ── Sonido ────────────────────────────────────────────────────────────────────
const soundButton = byId<HTMLButtonElement>('sound');
let audible = false;
soundButton.addEventListener('click', () => {
  if (audible) {
    audible = false;
    sound.setMuted(true);
    soundButton.textContent = 'Activar sonido';
    return;
  }
  void sound.resume().then((running) => {
    if (!running) return;
    audible = true;
    sound.setMuted(false);
    soundButton.textContent = 'Silenciar';
  });
});

// ── Panel y teclado ───────────────────────────────────────────────────────────
const panel = byId('panel');
const toggle = byId<HTMLButtonElement>('toggle');
const showPanel = (open: boolean): void => {
  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('panel-open', open);
};
showPanel(!narrow.matches);
narrow.addEventListener('change', () => showPanel(!narrow.matches));
toggle.addEventListener('click', () => showPanel(Boolean(panel.hidden)));
panel.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !narrow.matches) return;
  showPanel(false);
  toggle.focus();
});
canvas.addEventListener('keydown', (event) => {
  if (event.key !== ' ') return;
  event.preventDefault();
  setPaused(!paused);
});

// ── Gráfica ───────────────────────────────────────────────────────────────────
byId('gpu').textContent = `Gráfica: ${gpu.name}`;
if (gpu.kind === 'integrated') {
  const help = /Windows/.test(navigator.userAgent)
    ? ' Si este equipo tiene también una dedicada, puedes pedirla en Configuración > Sistema > Pantalla > Gráficos > tu navegador > Alto rendimiento, y luego reiniciar el navegador.'
    : '';
  byId('notice-text').textContent = `El navegador está usando la gráfica integrada.${help}`;
  byId('notice').hidden = false;
  byId('notice-close').addEventListener('click', () => (byId('notice').hidden = true));
}

// ── Cuadro a cuadro ───────────────────────────────────────────────────────────
let last: number | undefined;
let work = 0;
let frames = 0;
let cpuMs = 0;

function report(): void {
  const mode = choice === 'auto' ? ' (auto)' : '';
  byId('status').textContent =
    `Calidad ${QUALITY_NAMES[level].toLowerCase()}${mode} · ${fps ? fps.toFixed(0) : '—'} cuadros/s`;
  fpsReadout.set(fps);
}

function frame(now: number): void {
  const start = performance.now();
  const elapsed = last === undefined ? 0 : now - last;
  last = now;
  const dt = Math.min(0.1, elapsed / 1000);
  if (!paused) advance(dt * rate);
  stage.update(dt); // también en pausa: la cámara y la cuadrícula siguen vivas
  stage.render();
  work += performance.now() - start;
  frames += 1;

  const stats = meter.push(elapsed);
  if (stats) {
    fps = stats.fps;
    cpuMs = work / frames;
    work = frames = 0;
    const next = choice === 'auto' ? auto.observe(stats) : undefined;
    if (next) applyQuality(next);
    hitsReadout.set(contacts);
    energyReadout.set(vessel.measure().energy);
    report();
  }
  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  meter.reset();
  last = undefined;
});

applyQuality(level);
hitsReadout.set(contacts);
energyReadout.set(vessel.measure().energy);
report();
requestAnimationFrame(frame);

// Para `scripts/measure.mjs` y para curiosear desde la consola :D
Object.assign(window, {
  placa: () => ({
    renderer: gpu.renderer,
    kind: gpu.kind,
    level,
    history: [...history],
    fps,
    cpuMs,
    particles: dust.grains,
    pixelRatio: stage.pixelRatio,
    contacts,
  }),
});
