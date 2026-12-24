/** Un núcleo esponjoso y dos células en órbita, sobre la cuadrícula : ) */
import { createStage, PALETTES } from '@placa/render';
import { CapsuleGeometry, SphereGeometry, type Vector3 } from 'three';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const stage = createStage({ canvas, orbit: { distance: 10.5 } });

// Cada cuerpo lleva su interior: pared, capas y centro de masa.
const nucleus = stage.createBody({
  geometry: new SphereGeometry(1.15, 64, 40),
  shell: { trabeculae: 1.5 },
  layers: [0.66, 0.4],
});
const cell = stage.createBody({ geometry: new SphereGeometry(0.46, 48, 32) });
const rod = stage.createBody({ geometry: new CapsuleGeometry(0.24, 0.62, 12, 32), layers: [0.6] });
stage.add(nucleus, cell, rod);

/** Elipse de Kepler con el núcleo en un foco. `period` en segundos. */
interface Orbit {
  size: number;
  eccentricity: number;
  tilt: number;
  period: number;
}

function place(out: Vector3, orbit: Orbit, time: number): Vector3 {
  const { size, eccentricity: e, tilt, period } = orbit;
  const mean = (2 * Math.PI * time) / period;
  let angle = mean;
  for (let i = 0; i < 8; i++) angle = mean + e * Math.sin(angle); // ecuación de Kepler
  const x = size * (Math.cos(angle) - e);
  const z = size * Math.sqrt(1 - e * e) * Math.sin(angle);
  return out.set(x, z * Math.sin(tilt), z * Math.cos(tilt));
}

const travellers = [
  { body: cell, orbit: { size: 2.25, eccentricity: 0.3, tilt: 0.35, period: 7 } },
  { body: rod, orbit: { size: 1.95, eccentricity: 0.12, tilt: -0.9, period: 4.8 } },
].map((item) => ({ ...item, trail: stage.createTrail({ seconds: 3.4 }) }));
stage.add(...travellers.map(({ trail }) => trail));

// Los cuerpos hunden la cuadrícula. Se leen solos en cada cuadro.
stage.setAttractors([
  { at: nucleus, radius: 1.15, depth: 2.6 },
  { at: cell, radius: 0.46, depth: 1.1 },
  { at: rod, radius: 0.46, depth: 1 },
]);

let paused = stage.reducedMotion; // quien pide menos movimiento, decide cuándo empieza
let time = 0;
function advance(dt: number): void {
  time += dt;
  for (const { body, orbit, trail } of travellers) {
    place(body.position, orbit, time);
    trail.push(body.position, dt);
  }
  nucleus.rotation.y = time * 0.12;
  rod.rotation.set(time * 0.9, 0, time * 0.5);
  // El único tinte: la célula, mientras cruza la parte cercana de su órbita.
  const near = (1.95 - cell.position.length()) / 0.35;
  cell.setDye(near);
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused) advance(dt);
  stage.update(dt); // también en pausa: la cámara y la cuadrícula siguen vivas
  stage.render();
  requestAnimationFrame(frame);
}
for (let i = 0; i < 500; i++) advance(1 / 60); // abre con las estelas ya dibujadas
requestAnimationFrame(frame);

const row = document.getElementById('buttons');
function addButton(label: string, onPress: () => void, isOn: () => boolean): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => {
    onPress();
    refresh();
  });
  buttons.push(() => button.setAttribute('aria-pressed', String(isOn())));
  row?.append(button);
}
const buttons: (() => void)[] = [];
function refresh(): void {
  document.body.style.setProperty('--background', stage.palette.background);
  document.body.style.setProperty('--text', stage.palette.text);
  for (const update of buttons) update();
}

for (const palette of Object.values(PALETTES)) {
  addButton(
    palette.name,
    () => stage.setPalette(palette),
    () => stage.palette.name === palette.name,
  );
}
addButton(
  'Invertir',
  () => stage.setInverted(!stage.inverted),
  () => stage.inverted,
);
addButton(
  'Pausa',
  () => (paused = !paused),
  () => paused,
);
refresh();
