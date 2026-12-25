/**
 * El núcleo de la suite: lo común a todos los laboratorios : )
 *
 * Escenario, sonido, tiempo, placa, calidad y teclado. Qué se ve dentro lo decide el
 * laboratorio que monta `host.ts`; aquí no se nombra ninguno.
 */
import { createKnob, createReadout, createSwitch } from '@placa/controls';
import {
  AutoQuality,
  createStage,
  FrameMeter,
  isDark,
  openCompute,
  PALETTES,
  QUALITY,
  QUALITY_LEVELS,
  QUALITY_NAMES,
  readGpu,
  type Attractor,
  type QualityChoice,
  type QualityLevel,
} from '@placa/render';
import { createSoundEngine } from '@placa/sound';
import { Raycaster, Vector2 } from 'three';
import { FlashLimiter } from './flash.js';
import { LabHost } from './host.js';
import { catalog } from './labs.js';
import './style.css';
import { listenTaps } from './tap.js';

const byId = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const canvas = byId<HTMLCanvasElement>('view');
const narrow = matchMedia('(max-width: 760px)');
const stage = createStage({ canvas });
const sound = createSoundEngine();
// Uno solo para todos: cambiar de laboratorio no reinicia la cuenta : )
const flashes = new FlashLimiter();

// ── Calidad ───────────────────────────────────────────────────────────────────
const gpu = readGpu(stage.renderer.getContext());
// Probar ultra en una integrada solo daría unos segundos a tirones: no se intenta.
const ceiling: QualityLevel = gpu.kind === 'integrated' ? 'high' : 'ultra';
const query = new URLSearchParams(location.search);
const requested = query.get('quality');
let choice: QualityChoice = QUALITY_LEVELS.includes(requested as QualityLevel)
  ? (requested as QualityLevel)
  : 'auto';
let level: QualityLevel = choice === 'auto' ? 'medium' : choice;
let auto = new AutoQuality(level, ceiling);
const meter = new FrameMeter();
let fps = 0;
const history: QualityLevel[] = [];

function applyQuality(next: QualityLevel): void {
  level = next;
  history.push(next);
  stage.setQuality(QUALITY[next]);
  host.instance?.onQuality?.(QUALITY[next], next);
}

// ── Mandos comunes ────────────────────────────────────────────────────────────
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
byId('knobs').append(speed.element);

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
byId('readouts').append(fpsReadout.element);

// ── Laboratorios ──────────────────────────────────────────────────────────────
const host = new LabHost({
  stage,
  sound,
  flash: () => flashes.allow(performance.now() / 1000),
  // Con `?backend=cpu` se ve la versión de referencia aunque haya WebGPU : )
  compute: () => (query.get('backend') === 'cpu' ? Promise.resolve(undefined) : openCompute()),
  level: () => level,
  knobsBefore: speed.element,
  extras: byId('extras'),
  readouts: byId('readouts'),
  message: (text) => (byId('lab-message').textContent = text),
});

const slides = new Map<string, HTMLInputElement>();
for (const { id, name } of catalog.labs) {
  const label = document.createElement('label');
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'lab';
  radio.addEventListener('change', () => (location.hash = id));
  slides.set(id, radio);
  label.append(radio, name);
  byId('labs').append(label);
}

let current: string | undefined;
function openFromAddress(): void {
  const asked = location.hash.slice(1);
  const lab = catalog.resolve(asked);
  // Una dirección que no existe se corrige, sin dejar otra entrada en el historial : )
  if (asked && asked !== lab.id) window.history.replaceState(null, '', `#${lab.id}`);
  if (lab.id === current) return;
  current = lab.id;
  const slide = slides.get(lab.id);
  if (slide) slide.checked = true;
  byId('blurb').textContent = lab.blurb;
  document.title = `Placa · ${lab.name}`;
  canvas.setAttribute(
    'aria-label',
    `${lab.description} Flechas para girar, más y menos para acercar, espacio para pausar.`,
  );
  // Cada laboratorio cuesta distinto: el automático vuelve a juzgar desde cero.
  if (choice === 'auto') auto = new AutoQuality(level, ceiling);
  meter.reset();
  void host.load(lab);
}
window.addEventListener('hashchange', openFromAddress);

const raycaster = new Raycaster();
const tapped = new Vector2();
listenTaps(canvas, (x, y) => {
  tapped.set((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2);
  raycaster.setFromCamera(tapped, stage.camera);
  host.instance?.onTap?.(raycaster.ray.clone());
});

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
const NONE: readonly Attractor[] = [];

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
  const lab = host.instance;
  if (!paused) lab?.update(dt * rate);
  stage.setAttractors(lab?.attractors?.() ?? NONE);
  stage.update(dt); // también en pausa: la cámara y la cuadrícula siguen vivas
  lab?.draw?.();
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
    host.measure();
    report();
  }
  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  meter.reset();
  last = undefined;
});

applyQuality(level);
openFromAddress();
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
    lab: current,
    ready: host.instance !== undefined,
    // Lo que hay en la escena y en la tarjeta: sirve para cazar fugas al cambiar.
    objects: stage.scene.children.length,
    geometries: stage.renderer.info.memory.geometries,
    particles: 0,
    contacts: 0,
    ...host.instance?.stats?.(),
    pixelRatio: stage.pixelRatio,
  }),
});
