/**
 * La máquina de péndulos: barra, hilos, lentejas y disco : )
 *
 * La física es de `@placa/physics`; aquí se mira, se suena y se apunta en la partitura.
 */
import { FixedStepper } from '@placa/core';
import { PendulumArray } from '@placa/physics';
import { FILM_GLSL, QUALITY } from '@placa/render';
import { noteFrequency, type ScaleName } from '@placa/sound';
import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  LineSegments,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import type { LabContext, LabInstance } from '../../lab.js';
import { Glow, LAYOUT, MAX_PENDULUMS, NoteBudget } from './rules.js';
import { Score } from './score.js';

const RADIANS = Math.PI / 180;
/** Frecuencia del grado 0: el sol grave, en Hz. */
const ROOT = 98;
/** Segundos que dura cada estela con la calidad al máximo. */
const TRAIL = 0.7;

const LINE_VERTEX = /* glsl */ `
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const LINE_FRAGMENT = /* glsl */ `
${FILM_GLSL}
void main() { gl_FragColor = expose(0.28, 0.0); }
`;

export function createPendulums({ stage, sound, values }: LabContext): LabInstance {
  const stepper = new FixedStepper(1 / 240);
  const settings = {
    count: Number(values['count']),
    angle: Number(values['angle']) * RADIANS,
    threshold: Number(values['threshold']) * RADIANS,
    gravity: Number(values['gravity']),
    damping: Number(values['damping']),
    tint: Number(values['tint']),
    scale: String(values['scale']) as ScaleName,
  };
  let model!: PendulumArray;
  /** Unidades de la escena por metro. */
  let scale = 1;
  let quiet = true;

  // ── Cuerpos: se crean todos una vez y se muestran los que toquen ─────────────
  const ball = new SphereGeometry(LAYOUT.bob, 24, 16);
  const rod = new CylinderGeometry(0.06, 0.06, LAYOUT.depth + 0.5, 20).rotateX(Math.PI / 2);
  const rim = new TorusGeometry(LAYOUT.outer + 0.12, 0.05, 10, 128).rotateX(Math.PI / 2);
  const hub = new CylinderGeometry(LAYOUT.inner - 0.12, LAYOUT.inner - 0.12, 0.1, 48);
  const bar = stage.createBody({ geometry: rod, layers: [0.5], core: 0 });
  bar.position.y = LAYOUT.pivot;
  const edge = stage.createBody({ geometry: rim, layers: [], core: 0, shell: { rim: 0.6 } });
  const axle = stage.createBody({ geometry: hub, core: 0.07, shell: { rim: 0.5 } });
  edge.position.y = axle.position.y = LAYOUT.disc;

  const bobs = Array.from({ length: MAX_PENDULUMS }, () =>
    stage.createBody({ geometry: ball, core: LAYOUT.core, layers: [0.74, 0.62, 0.5] }),
  );
  const trails = bobs.map(() =>
    stage.createTrail({ seconds: TRAIL, points: 24, width: 3, light: 0.22 }),
  );
  const glows = bobs.map(() => new Glow());
  const notes = new NoteBudget();
  const score = new Score(stage);

  // Hilos y, al final, la pluma del disco: un solo trazo para todos.
  const lines = new Float32Array((MAX_PENDULUMS + 1) * 6);
  const wires = new BufferGeometry();
  const wireAt = new BufferAttribute(lines, 3).setUsage(DynamicDrawUsage);
  wires.setAttribute('position', wireAt);
  const wireMaterial = new ShaderMaterial({
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    uniforms: { ...stage.film.uniforms },
  });
  stage.film.adopt(wireMaterial);
  const strings = new LineSegments(wires, wireMaterial);
  strings.frustumCulled = false;

  stage.add(...score.meshes, edge, axle, strings, bar, ...trails, ...bobs);

  let attractors: { at: (typeof bobs)[number]; radius: number; depth: number }[] = [];

  /** Lleva la escena a lo que dice el modelo. */
  function place(dt: number): void {
    const { count, angle, length } = model;
    for (let i = 0; i < count; i++) {
      const z = LAYOUT.depth * (i / (count - 1) - 0.5);
      const long = length[i] * scale;
      const bob = bobs[i];
      bob.position.set(long * Math.sin(angle[i]), LAYOUT.pivot - long * Math.cos(angle[i]), z);
      bob.setDye(glows[i].level);
      trails[i].push(bob.position, dt);
      const at = i * 6;
      lines[at] = 0;
      lines[at + 1] = LAYOUT.pivot;
      lines[at + 2] = lines[at + 5] = z;
      lines[at + 3] = bob.position.x;
      lines[at + 4] = bob.position.y;
    }
    const pen = count * 6;
    lines.set([0, LAYOUT.disc, LAYOUT.inner, 0, LAYOUT.disc, LAYOUT.outer], pen);
    wireAt.needsUpdate = true;
    score.turn(model.phase);
  }

  function release(): void {
    model.release(settings.angle);
    score.reset(settings.count);
    for (const glow of glows) glow.reset();
    for (const trail of trails) trail.restart();
  }

  /** Un modelo nuevo con otra cantidad. */
  function build(): void {
    model = new PendulumArray(settings.count);
    model.gravity = settings.gravity;
    model.damping = settings.damping;
    model.threshold = settings.threshold;
    model.onCross = (i, speed) => {
      score.mark(model.phase, i, settings.threshold / settings.angle);
      if (quiet) return;
      const now = performance.now() / 1000;
      glows[i].trigger(now);
      if (!notes.take(now)) return;
      // El más largo es el más grave; la fuerza, por la rapidez de la lenteja en m/s.
      sound.strike({
        frequency: noteFrequency(settings.scale, i, ROOT),
        velocity: Math.min(0.7, 0.18 + 0.2 * speed * model.length[i]),
        brightness: 0.35,
        decay: 0.9,
      });
    };
    scale = LAYOUT.reach / model.length[0];
    bobs.forEach((bob, i) => (bob.visible = i < settings.count));
    trails.forEach((trail, i) => (trail.visible = i < settings.count));
    wires.setDrawRange(0, (settings.count + 1) * 2);
    attractors = bobs
      .slice(0, settings.count)
      .map((at) => ({ at, radius: LAYOUT.bob, depth: 0.45 }));
    release();
  }

  const tick = (dt: number): void => {
    model.step(dt);
    score.write(model.phase, model.angle, settings.angle);
  };

  function update(dt: number): void {
    stepper.advance(dt, tick);
    for (let i = 0; i < model.count; i++) glows[i].advance(dt, settings.tint);
    place(dt);
  }

  // Abre ya en movimiento, con una vuelta de partitura escrita y la serpiente formada.
  build();
  const warm = Math.round(1.2 * model.cycleSeconds() * 240);
  for (let i = 0; i < warm; i++) tick(1 / 240);
  score.settle();
  place(0);
  for (let i = 0; i < 40; i++) update(1 / 60);
  let counted = model.crossings;
  quiet = false;

  return {
    update,
    readouts: () => [
      { id: 'energy', label: 'Energía', value: model.energy(), unit: 'J/kg' },
      { id: 'notes', label: 'Notas', value: model.crossings - counted, digits: 0 },
      { id: 'cycle', label: 'Ciclo', value: 100 * (model.phase % 1), unit: '%', digits: 0 },
    ],
    onParam(id, value) {
      if (id === 'count') {
        settings.count = Number(value);
        counted = 0;
        build();
      } else if (id === 'angle') {
        settings.angle = Number(value) * RADIANS;
        counted = 0;
        release();
      } else if (id === 'threshold') {
        settings.threshold = model.threshold = Number(value) * RADIANS;
      } else if (id === 'gravity') {
        settings.gravity = model.gravity = Number(value);
      } else if (id === 'damping') {
        settings.damping = model.damping = Number(value);
      } else if (id === 'tint') settings.tint = Number(value);
      else if (id === 'scale') settings.scale = String(value) as ScaleName;
      place(0); // en pausa también se ve el cambio
    },
    onAction(id) {
      if (id !== 'release') return;
      counted = 0;
      release();
      place(0);
    },
    attractors: () => attractors,
    onQuality({ layers, trail }) {
      for (const bob of bobs) bob.setLayers(layers);
      const seconds = trail <= QUALITY.low.trail ? 0.05 : TRAIL * trail;
      for (const item of trails) item.setVisibleSeconds(seconds);
    },
    stats: () => ({ contacts: model.crossings - counted }),
    dispose() {
      score.dispose();
      for (const object of [bar, edge, axle, ...bobs, ...trails]) object.dispose();
      strings.removeFromParent();
      for (const resource of [ball, rod, rim, hub, wires, wireMaterial]) resource.dispose();
    },
  };
}
