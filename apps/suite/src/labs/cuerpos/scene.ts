/**
 * La bandeja donde caen y chocan los cuerpos : )
 *
 * La física es de `@placa/physics`; aquí se mira, se escucha y se lanza.
 */
import { FixedStepper } from '@placa/core';
import { createRigidWorld, type Impact, type RigidBodyState } from '@placa/physics';
import { FILM_GLSL, type RadiographicBody, type RadiographicOptions } from '@placa/render';
import {
  BufferGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  LineSegments,
  ShaderMaterial,
  Vector3,
  type Ray,
} from 'three';
import type { LabContext, LabInstance, LabStage } from '../../lab.js';
import {
  dropFromAbove,
  LIMITS,
  nextKind,
  RAIN_EVERY,
  ROLLING,
  STEP,
  strikeTone,
  throwAt,
  TRAY,
  type Recipe,
} from './rules.js';
import { createFrame, createShape } from './shapes.js';

/** Cómo se ve cada material: el acero es denso, el vidrio casi solo borde, el hueso esponjoso. */
const LOOK: Readonly<Record<RigidBodyState['material'], RadiographicOptions>> = {
  steel: { base: 0.13, rim: 0.85, power: 2 },
  wood: { base: 0.07, rim: 0.7, power: 2.6 },
  rubber: { base: 0.09, rim: 0.6, power: 1.8 },
  glass: { base: 0.012, rim: 0.95, power: 4.5 },
  bone: { base: 0.04, rim: 0.7, power: 2.6, trabeculae: 1.3 },
};
/** Cuerpos que hunden la cuadrícula: los más nuevos. */
const HEAVY = 12;
/** Segundos en que se encoge un cuerpo que se va. */
const LEAVE = 0.3;
/** Mínimo entre dos notas, en s: más juntas se vuelven ruido. */
const NOTE_GAP = 0.035;

interface View {
  readonly mesh: RadiographicBody;
  readonly state: RigidBodyState;
}

/** Líneas que siguen a la placa: el suelo cuadriculado y el borde de la bandeja. */
function createTray(stage: LabStage): { lines: LineSegments[]; dispose(): void } {
  const points: number[] = [];
  const cells = 8;
  for (let i = 0; i <= cells; i++) {
    const at = (i / cells) * 2 * TRAY - TRAY;
    points.push(-TRAY, 0, at, TRAY, 0, at, at, 0, -TRAY, at, 0, TRAY);
  }
  const floor = new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(points, 3),
  );
  const box = createFrame(TRAY, 0.4);
  const frame = new EdgesGeometry(box);
  box.dispose();
  const paint = (light: number): ShaderMaterial => {
    const material = new ShaderMaterial({
      vertexShader:
        'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${FILM_GLSL}\nvoid main() { gl_FragColor = expose(${light}, 0.0); }`,
      uniforms: { ...stage.film.uniforms },
    });
    stage.film.adopt(material);
    return material;
  };
  const materials = [paint(0.16), paint(0.42)];
  const lines = [new LineSegments(floor, materials[0]), new LineSegments(frame, materials[1])];
  return {
    lines,
    dispose() {
      stage.remove(...lines);
      for (const item of [floor, frame, ...materials]) item.dispose();
    },
  };
}

export async function createBodies(context: LabContext): Promise<LabInstance> {
  const { stage, sound, rng, values, flash, signal } = context;
  const model = await createRigidWorld({
    rng,
    tray: TRAY,
    rollingDamping: ROLLING,
    limit: LIMITS.medium,
  });
  // Cambió de laboratorio mientras bajaba el motor: nada que montar.
  if (signal.aborted) {
    model.dispose();
    return { update: () => {}, readouts: () => [], dispose: () => {} };
  }
  const stepper = new FixedStepper(STEP, 24);
  const recipe: { -readonly [K in keyof Recipe]: Recipe[K] } = {
    shape: String(values['shape']),
    material: String(values['material']),
    size: Number(values['size']),
    offset: Number(values['offset']),
  };
  let rain = Boolean(values['rain']);

  // ── Cuerpos ──────────────────────────────────────────────────────────────────
  const tray = createTray(stage);
  stage.add(...tray.lines);
  const geometries = new Map<string, BufferGeometry>();
  const views = new Map<number, View>();
  const leaving: { mesh: RadiographicBody; size: number; left: number }[] = [];
  const attractors: { at: RadiographicBody; radius: number; depth: number }[] = [];
  let layers = 1;

  function geometryFor({ shape, offset }: RigidBodyState): BufferGeometry {
    const key = `${shape} ${offset}`;
    let geometry = geometries.get(key);
    if (!geometry) {
      geometry = createShape(shape, offset);
      geometries.set(key, geometry);
    }
    return geometry;
  }

  function show(state: RigidBodyState): void {
    const mesh = stage.createBody({
      geometry: geometryFor(state),
      shell: LOOK[state.material],
      layers: [0.66, 0.4],
      core: state.shape === 'vertebra' ? 0.2 : 0.22,
    });
    mesh.setLayers(layers);
    views.set(state.id, { mesh, state });
    stage.add(mesh);
  }

  /** Pone cada malla donde está su cuerpo y retira las de quienes se fueron. */
  function place(dt: number): void {
    const bodies = model.bodies;
    const alive = new Set<number>();
    for (const state of bodies) {
      alive.add(state.id);
      if (!views.has(state.id)) show(state);
      const view = views.get(state.id);
      if (!view) continue;
      view.mesh.position.set(...state.position);
      view.mesh.quaternion.set(...state.rotation);
      view.mesh.scale.setScalar(state.size);
    }
    for (const [id, { mesh, state }] of views) {
      if (alive.has(id)) continue;
      views.delete(id);
      leaving.push({ mesh, size: state.size, left: LEAVE });
    }
    // Se van encogiéndose, no de golpe : )
    for (let i = leaving.length - 1; i >= 0; i--) {
      const gone = leaving[i];
      gone.left -= dt;
      if (gone.left > 0) gone.mesh.scale.setScalar((gone.size * gone.left) / LEAVE);
      else {
        gone.mesh.dispose();
        leaving.splice(i, 1);
      }
    }
    attractors.length = 0;
    for (const { id, size, mass } of bodies.slice(-HEAVY)) {
      const view = views.get(id);
      if (view) {
        const depth = 0.25 + Math.min(0.9, mass.mass / 250);
        attractors.push({ at: view.mesh, radius: size, depth });
      }
    }
  }

  // ── Golpes: nota y, a lo sumo de a uno, tinte ────────────────────────────────
  let time = 0;
  let lastNote = -Infinity;
  let tinted: number | undefined;
  let dyeAge = Infinity;
  let strongest = 0;
  let quiet = true;

  model.onImpact = ({ body, speed, impulse }: Impact) => {
    if (quiet) return;
    strongest = Math.max(strongest, impulse);
    if (time - lastNote >= NOTE_GAP) {
      lastNote = time;
      sound.strike(strikeTone(body.material, body.mass.mass, speed));
    }
    if (speed > 1.5 && dyeAge > 0.6 && flash()) {
      const before = tinted === undefined ? undefined : views.get(tinted);
      before?.mesh.setDye(0);
      tinted = body.id;
      dyeAge = 0;
    }
  };

  function dye(dt: number): void {
    dyeAge += dt;
    if (tinted === undefined) return;
    // Sube en 0.12 s y se apaga despacio: un brillo, no un parpadeo.
    const level = Math.min(1, dyeAge / 0.12) * Math.exp(-Math.max(0, dyeAge - 0.12) / 0.45);
    views.get(tinted)?.mesh.setDye(level);
  }

  // ── Lanzar ───────────────────────────────────────────────────────────────────
  const drop = (): void => {
    const kind = nextKind(recipe, rng);
    model.add({ ...kind, ...dropFromAbove(kind.size, rng) });
  };

  function launch(target: readonly [number, number], from: readonly [number, number]): void {
    const kind = nextKind(recipe, rng);
    const around = (): number => (rng() - 0.5) * 8;
    model.add({
      ...kind,
      ...throwAt(target, from, kind.size),
      spin: [around(), around(), around()],
    });
    place(0); // en pausa también se ve lo lanzado
  }

  /** El lado desde el que mira la cámara, sobre el suelo. */
  function side(): [number, number] {
    const { x, z } = stage.camera.position;
    const length = Math.hypot(x, z) || 1;
    return [x / length, z / length];
  }

  let sinceRain = 0;
  const tick = (h: number): void => {
    time += h;
    if (rain) {
      sinceRain += h;
      if (sinceRain >= RAIN_EVERY) {
        sinceRain = 0;
        drop();
      }
    }
    model.step(h);
  };

  function update(dt: number): void {
    stepper.advance(dt, tick);
    place(dt);
    dye(dt);
  }

  // Abre ya en movimiento: unos cuantos en el suelo y otros en el aire.
  for (let i = 0; i < 22; i++) {
    drop();
    for (let k = 0; k < (i < 16 ? 14 : 8); k++) model.step(STEP);
  }
  model.resetHits();
  place(0);
  quiet = false;

  const floor = new Vector3();

  return {
    update,
    readouts: () => {
      const { kinetic } = model.measure();
      return [
        { id: 'kinetic', label: 'Energía cinética', value: kinetic, unit: 'J', digits: 0 },
        { id: 'hits', label: 'Golpes', value: model.impacts, digits: 0 },
        {
          id: 'bodies',
          label: 'Cuerpos',
          value: 0,
          text: `${model.bodies.length} de ${model.limit}`,
        },
        { id: 'strongest', label: 'Mayor golpe', value: strongest, unit: 'kg·m/s', digits: 0 },
      ];
    },
    onParam(id, value) {
      if (id === 'shape' || id === 'material') recipe[id] = String(value);
      else if (id === 'size' || id === 'offset') recipe[id] = Number(value);
      else if (id === 'rain') rain = Boolean(value);
    },
    onAction(id) {
      if (id === 'throw') {
        const aim = (): number => (rng() - 0.5) * TRAY;
        launch([aim(), aim()], side());
      } else if (id === 'clear') {
        model.clear();
        model.resetHits();
        strongest = 0;
        sinceRain = 0;
        place(LEAVE); // de golpe: en pausa no habría quien los encogiera
      }
    },
    onTap(ray: Ray) {
      // Donde el rayo toca el suelo; si mira al cielo no hay a dónde lanzar.
      const reach = -ray.origin.y / ray.direction.y;
      if (!(reach > 0)) return;
      ray.at(reach, floor);
      if (Math.max(Math.abs(floor.x), Math.abs(floor.z)) > TRAY * 1.25) return;
      launch([floor.x, floor.z], side());
    },
    attractors: () => attractors,
    onQuality(settings, level) {
      model.limit = LIMITS[level];
      layers = settings.layers;
      for (const { mesh } of views.values()) mesh.setLayers(layers);
      place(0);
    },
    stats: () => ({ bodies: model.bodies.length, contacts: model.impacts }),
    dispose() {
      for (const { mesh } of [...views.values(), ...leaving]) mesh.dispose();
      for (const geometry of geometries.values()) geometry.dispose();
      tray.dispose();
      model.dispose();
    },
  };
}
