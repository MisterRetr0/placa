/**
 * El mapa y, al lado, el péndulo que se eligió con sus gemelos : )
 *
 * El mapa lo calcula WebGPU si se puede y, si no, el procesador; la escena no nota la
 * diferencia. Los gemelos van siempre en el procesador, con 64 bits.
 */
import { FixedStepper } from '@placa/core';
import type { AngleWindow } from '@placa/physics';
import {
  FILM_GLSL,
  QUALITY,
  RadiographicMaterial,
  type Compute,
  type QualityLevel,
} from '@placa/render';
import {
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  LineSegments,
  Matrix4,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  Plane,
} from 'three';
import type { LabContext, LabInstance } from '../../lab.js';
import { createCpuAtlas } from './cpu.js';
import { sameWindow, type Atlas } from './field.js';
import { createGpuAtlas } from './gpu.js';
import { createPlate, SIDE } from './plate.js';
import {
  betweenWindows,
  CAMERA,
  DEGREE,
  fromWindow,
  growthText,
  LIGHT_LAG,
  pendulumsText,
  PLANS,
  RANGES,
  smooth,
  togetherText,
  toWindow,
  twinLevel,
  twinPitch,
  zoomWindow,
} from './rules.js';
import { Twins } from './twins.js';

/** Edad con la que abre el mapa, en segundos: aún liso, a punto de desmoronarse. */
const HEAD_START = 1.6;
/** Con menos movimiento abre en pausa: esa imagen quieta ya tiene que enseñar el caos. */
const STILL_START = 5;
/** Segundos ya caídos de los gemelos al abrir. */
const TWINS_START = 0.8;
/** Segundos de reloj que dura el viaje de un aumento a otro. */
const TRAVEL = 0.7;
/** Largo de cada varilla en la escena. */
const ROD = 0.5;
const BOB = 0.105;
const TRAIL = 1.6;
/**
 * Los gemelos son tenues a propósito. Pasan en fila por el mismo sitio: si cada uno oscureciera
 * de verdad una placa clara, ese sitio parpadearía más de tres veces por segundo :o
 */
const GHOST = { rim: 0.07, wire: 0.05, trail: 0.04 };
/** En una placa oscura la misma luz cambia mucho menos la luminancia: ahí brillan más. */
const GHOST_GLOW = 2.8;
/** Pared y capa interior de cada gemelo, respecto a la lenteja del elegido. */
const GHOST_SIZES = [0.62, 0.34];
/** Segundos que tarda el fondo en ceder al péndulo. */
const SINK = 1.2;
/** Separación en profundidad entre gemelos: de lado se ven como un mazo de placas. */
const LAYER = 0.07;

const LINE_VERTEX = /* glsl */ `
attribute float aLight;
varying float vLight;
void main() {
  vLight = aLight;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const LINE_FRAGMENT = /* glsl */ `
${FILM_GLSL}
varying float vLight;
uniform float uGlow;
void main() { gl_FragColor = expose(vLight * uGlow, 0.0); }
`;

export async function createAtlas(context: LabContext): Promise<LabInstance> {
  const { stage, sound, values, signal } = context;
  const compute = await context.compute();
  let device: Compute | undefined = signal.aborted ? undefined : compute;
  if (signal.aborted) compute?.dispose();

  const point = { a: Number(values['upper']) * DEGREE, b: Number(values['lower']) * DEGREE };
  let count = Number(values['twins']);
  let gap = Number(values['difference']) * DEGREE;
  let zoom = Number(values['zoom']);

  // ── Mapa ─────────────────────────────────────────────────────────────────────
  let level: QualityLevel = 'medium';
  /** La ventana calculada, la que se ve y la que se pidió. */
  let shown: AngleWindow = zoomWindow(point.a, point.b, zoom);
  let view = shown;
  let from = shown;
  let goal = shown;
  let travel = 1;
  /** Segundos simulados desde que se soltó el mapa. */
  let age = stage.reducedMotion ? STILL_START : HEAD_START;
  /** Pasos que faltan para ponerse al día. */
  let owed = 0;
  /** Segundos de reloj desde el último paso: después de un rato la luz ya se asentó. */
  let idle = 0;
  let atlas = make();
  let stepper = pace();
  /** El nivel de verdad llega con el primer `onQuality`, justo después de crear. */
  let opening = true;

  /**
   * Más de 1/24 s simulado por cuadro no: un cuadro lento pediría más pasos y el siguiente sería
   * peor. Si el equipo no alcanza, el mapa va en cámara lenta y su edad lo dice.
   */
  function pace(): FixedStepper {
    return new FixedStepper(atlas.plan.dt, Math.ceil(1 / (24 * atlas.plan.dt)));
  }

  function make(): Atlas {
    if (device) {
      try {
        return createGpuAtlas(device.device, PLANS.webgpu[level], shown);
      } catch (error) {
        console.warn('El mapa sigue en el procesador:', error);
        device.dispose();
        device = undefined;
      }
    }
    return createCpuAtlas(PLANS.cpu[level], shown);
  }

  /** El mapa acaba de soltarse: que alcance la edad que ya tenía. */
  function catchUp(): void {
    const { dt, reach } = atlas.plan;
    owed = Math.round(Math.min(age, reach) / dt);
    idle = 0;
  }

  /** Va a otra ventana. Al acercarse, el cálculo cambia al llegar; si no, antes de salir. */
  function look(next: AngleWindow): void {
    from = view;
    goal = next;
    travel = stage.reducedMotion ? 1 : 0;
    if (travel === 1 || next.span >= from.span) focus(next);
    if (travel === 1) view = next;
  }

  function focus(next: AngleWindow): void {
    if (sameWindow(shown, next)) return;
    shown = next;
    atlas.release(shown);
    catchUp();
  }

  device?.onLost(() => {
    if (disposed) return;
    device = undefined;
    atlas.dispose();
    atlas = make();
    stepper = pace();
    catchUp();
  });
  let disposed = false;

  // ── Escena ───────────────────────────────────────────────────────────────────
  const plate = createPlate(stage);
  const twins = new Twins();
  const ball = new SphereGeometry(BOB, 32, 20);
  const bone = new CapsuleGeometry(0.035, ROD - BOB * 2, 6, 16);
  const nail = new TorusGeometry(0.075, 0.022, 10, 32);
  const pivot = stage.createBody({ geometry: nail, layers: [], core: 0, shell: { rim: 0.7 } });
  const bones = [0, 1].map(() =>
    stage.createBody({ geometry: bone, layers: [0.5], core: 0, shell: { base: 0.08, rim: 0.5 } }),
  );
  // El centro teñido es solo del elegido: es su punto en el mapa.
  const bobs = [0, 1].map(() =>
    stage.createBody({
      geometry: ball,
      layers: [0.7, 0.55, 0.42],
      core: BOB * 0.42,
      shell: { base: 0.06, rim: 0.7 },
    }),
  );
  for (const bob of bobs) bob.setDye(1);
  // De cada gemelo se dibuja la punta, todas de una vez.
  const ghostMaterial = new RadiographicMaterial(stage.film, { base: 0.01 });
  const ghosts = new InstancedMesh(ball, ghostMaterial, RANGES.twins.max * GHOST_SIZES.length);
  ghosts.instanceMatrix.setUsage(DynamicDrawUsage);
  ghosts.frustumCulled = false;
  const ghostAt = new Matrix4();
  const trails = Array.from({ length: RANGES.twins.max }, (_, i) =>
    stage.createTrail({ seconds: TRAIL, width: i ? 2.5 : 4, light: i ? GHOST.trail : 0.3 }),
  );

  // Varillas de los gemelos y el hilo del mapa al clavo: un solo trazo para todos.
  const segments = RANGES.twins.max * 2 + 1;
  const wires = new BufferGeometry();
  const wireAt = new BufferAttribute(new Float32Array(segments * 6), 3).setUsage(DynamicDrawUsage);
  const wireLight = new Float32Array(segments * 2).fill(GHOST.wire);
  wireLight.fill(0.16, 0, 2);
  wires.setAttribute('position', wireAt);
  wires.setAttribute('aLight', new BufferAttribute(wireLight, 1));
  const wireMaterial = new ShaderMaterial({
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    uniforms: { ...stage.film.uniforms, uGlow: { value: 0 } },
  });
  stage.film.adopt(wireMaterial);
  const strings = new LineSegments(wires, wireMaterial);
  strings.frustumCulled = false;
  stage.add(plate.group, strings, pivot, ...trails, ...bones, ...bobs, ghosts);

  const hub = new Vector3();
  const spot = new Vector3();
  const elbow = new Vector3();
  const end = new Vector3();
  let scale = 1;
  /** Dónde pesa el péndulo en el fondo: lo sigue de lejos. */
  const weight = new Object3D();
  const attractors = [
    { at: plate.group, radius: 1.4, depth: 0.9 },
    { at: weight, radius: 0.7, depth: 0.8 },
  ];

  /** Al lado en una pantalla ancha y arriba en un teléfono de pie. */
  function arrange(aspect: number): void {
    const side = 2 * Math.tan(18 * DEGREE) * CAMERA.distance; // lo que cabe en el lado corto
    const reach = 2 * ROD + BOB;
    if (aspect < 1) {
      scale = Math.min(1.35, (side * 0.92) / SIDE);
      const top = SIDE + 0.35 + 2 * reach;
      plate.group.position.set(0, (SIDE - top) * 0.5 * scale, 0);
      hub.set(0, (top * 0.5 - reach) * scale, 0);
    } else {
      const wide = SIDE + 0.45 + 2 * reach;
      // A la derecha va el panel de mandos.
      const panel = aspect > 1.25 ? 2.3 : 0;
      scale = Math.min(1, (side * aspect - panel) / (wide + 1));
      const left = (-wide * scale - panel) / 2;
      plate.group.position.set(left + (SIDE / 2) * scale, 0, 0);
      hub.set(left + (wide - reach) * scale, 0, 0);
    }
    plate.group.scale.setScalar(scale);
    pivot.position.copy(hub);
    weight.position.copy(hub);
    for (const body of [pivot, ...bones, ...bobs]) body.scale.setScalar(scale);
  }
  let arranged = 0;

  /** Ajusta los gemelos a la placa que se ve. */
  function light(): void {
    const glow = stage.film.uniforms.uEmissive.value ? GHOST_GLOW : 1;
    if (glow === wireMaterial.uniforms['uGlow'].value) return;
    wireMaterial.uniforms['uGlow'].value = glow;
    ghostMaterial.uniforms['uRim'].value = GHOST.rim * glow;
    for (const trail of trails.slice(1))
      trail.material.uniforms['uLight'].value = GHOST.trail * glow;
  }

  /** Lleva la escena a lo que dicen los gemelos. */
  function place(dt: number): void {
    const { aspect } = stage.camera;
    if (aspect !== arranged) {
      arranged = aspect;
      arrange(aspect);
      for (const trail of trails) trail.restart();
    }
    const long = ROD * scale;
    const { size } = twins;
    for (let i = 0; i < RANGES.twins.max; i++) {
      const alive = i < size;
      trails[i].visible = alive;
      if (!alive) continue;
      const { a, b } = twins.poses[i];
      const z = hub.z - i * LAYER * scale;
      elbow.set(hub.x + long * Math.sin(a), hub.y - long * Math.cos(a), z);
      end.set(elbow.x + long * Math.sin(b), elbow.y - long * Math.cos(b), z);
      trails[i].push(end, dt);
      if (i === 0) {
        bobs[0].position.copy(elbow);
        bobs[1].position.copy(end);
        bones[0].position.copy(elbow).add(hub).multiplyScalar(0.5);
        bones[1].position.copy(elbow).add(end).multiplyScalar(0.5);
        bones[0].rotation.z = a;
        bones[1].rotation.z = b;
      } else {
        GHOST_SIZES.forEach((part, j) => {
          const size = part * scale;
          ghostAt.makeScale(size, size, size).setPosition(end);
          ghosts.setMatrixAt((i - 1) * GHOST_SIZES.length + j, ghostAt);
        });
      }
      const at = (i * 2 + 1) * 2;
      wireAt.setXYZ(at, hub.x, hub.y, hub.z);
      wireAt.setXYZ(at + 1, elbow.x, elbow.y, z);
      wireAt.setXYZ(at + 2, elbow.x, elbow.y, z);
      wireAt.setXYZ(at + 3, end.x, end.y, z);
    }
    // Si la cuadrícula siguiera a cada lenteja, sus cuadros parpadearían en las placas claras.
    weight.position.lerp(bobs[0].position, 1 - Math.exp(-dt / SINK));
    ghosts.count = (size - 1) * GHOST_SIZES.length;
    ghosts.instanceMatrix.needsUpdate = true;
    wires.setDrawRange(0, (size * 2 + 1) * 2);
    wireAt.needsUpdate = true;
  }

  /** El hilo que une el punto del mapa con su péndulo. */
  function tether(): void {
    const [u, v] = toWindow(view, point.a, point.b);
    const inside = u >= 0 && u <= 1 && v >= 0 && v <= 1;
    spot.set((u - 0.5) * SIDE, (v - 0.5) * SIDE, 0).multiplyScalar(scale);
    spot.add(plate.group.position);
    if (!inside) spot.copy(hub);
    wireAt.setXYZ(0, spot.x, spot.y, spot.z);
    wireAt.setXYZ(1, hub.x, hub.y, hub.z);
  }

  function drop(glide = !stage.reducedMotion): void {
    twins.release({ start: point, count, gap, glide });
    if (!glide) for (const trail of trails) trail.restart();
  }

  /** Otro punto: se suelta al lado y, si no se veía, el mapa va a buscarlo. */
  function choose(a: number, b: number): void {
    point.a = a;
    point.b = b;
    const [u, v] = toWindow(goal, a, b);
    if (u < 0 || u > 1 || v < 0 || v > 1) look(zoomWindow(a, b, zoom));
    drop();
  }

  // ── Sonido: una voz por gemelo ───────────────────────────────────────────────
  let voices: ReturnType<typeof sound.voice>[] = [];
  function choir(): void {
    while (voices.length > count) voices.pop()?.stop();
    while (voices.length < count) voices.push(sound.voice({ frequency: 110, level: 0 }));
  }
  /** Si hubo `update` desde el último cuadro: sin él hay pausa y las voces callan. */
  let running = false;

  choir();
  drop(false);
  for (let i = 0; i < TWINS_START * 60; i++) {
    twins.update(1 / 60);
    place(1 / 60);
  }
  let last = performance.now() / 1000;
  /** Un toque ya aplicado: la perilla que se mueve después no lo redondea. */
  let tapped = false;

  const plane = new Plane(new Vector3(0, 0, 1), 0);
  const touched = new Vector3();
  const tick = (dt: number): void => {
    atlas.step(1);
    age += dt;
  };

  return {
    update(dt) {
      stepper.advance(dt, tick);
      twins.update(dt);
      place(dt);
      idle = 0;
      running = true;
    },
    draw() {
      const now = performance.now() / 1000;
      const dt = Math.min(0.1, now - last); // s de reloj: el ojo no sabe de cámara lenta
      last = now;
      if (travel < 1) {
        travel = Math.min(1, travel + dt / TRAVEL);
        view = travel < 1 ? betweenWindows(from, goal, smooth(travel)) : goal;
        if (travel === 1) focus(goal);
      }
      if (stage.camera.aspect !== arranged) place(0);
      // Mientras se pone al día la luz espera: a cámara rápida el orden parpadearía.
      const rushing = owed > 0;
      if (rushing) {
        const steps = Math.min(owed, atlas.plan.rush);
        atlas.step(steps);
        owed -= steps;
        idle = 0;
      }
      if (idle < 12 * LIGHT_LAG) atlas.draw(rushing ? 0 : 1 - Math.exp(-dt / LIGHT_LAG));
      idle += dt;
      plate.setField(atlas.texture);
      plate.setView(view, shown);
      plate.setSpot(view, point.a, point.b);
      tether();
      light();
      wireAt.needsUpdate = true;
      voices.forEach((voice, i) => {
        const { height, speed } = twins.tip(i);
        voice.set(twinPitch(height), running ? twinLevel(count, speed) : 0);
      });
      running = false;
    },
    readouts: () => [
      {
        id: 'growth',
        label: 'Separación',
        value: twins.growth(),
        text: growthText(twins.growth()),
      },
      { id: 'apart', label: 'Entre gemelos', value: twins.separation() / DEGREE, unit: '°' },
      {
        id: 'together',
        label: 'Juntos durante',
        value: twins.split ?? twins.time,
        text: togetherText(twins.time, twins.split),
      },
      { id: 'age', label: 'Edad del mapa', value: age, unit: 's', digits: 0 },
      {
        id: 'pendulums',
        label: 'Péndulos',
        value: atlas.plan.side ** 2,
        text: pendulumsText(atlas.plan.side ** 2, atlas.backend),
      },
    ],
    onParam(id, value) {
      if (id === 'upper' || id === 'lower') {
        if (tapped) return;
        const angle = Number(value) * DEGREE;
        choose(id === 'upper' ? angle : point.a, id === 'lower' ? angle : point.b);
      } else if (id === 'twins') {
        count = Number(value);
        choir();
        drop();
      } else if (id === 'difference') {
        gap = Number(value) * DEGREE;
        drop();
      } else if (id === 'zoom') {
        zoom = Number(value);
        look(zoomWindow(point.a, point.b, zoom));
      }
      place(0); // en pausa también se ve el cambio
    },
    onAction(id) {
      if (id !== 'release') return;
      age = 0;
      atlas.release(shown);
      owed = 0;
      idle = 0;
      drop();
      place(0);
    },
    onTap(ray) {
      if (!ray.intersectPlane(plane, touched)) return;
      touched.sub(plate.group.position).divideScalar(SIDE * scale);
      const u = touched.x + 0.5;
      const v = touched.y + 0.5;
      if (u < 0 || u > 1 || v < 0 || v > 1) return;
      const [a, b] = fromWindow(view, u, v);
      choose(a, b);
      tapped = true;
      context.setParam('upper', a / DEGREE);
      context.setParam('lower', b / DEGREE);
      tapped = false;
      place(0);
    },
    attractors: () => attractors,
    onQuality({ layers, trail }, next) {
      for (const bob of bobs) bob.setLayers(layers);
      for (const body of bones) body.setLayers(layers);
      const seconds = trail <= QUALITY.low.trail ? 0.4 : TRAIL * trail;
      for (const item of trails) item.setVisibleSeconds(seconds);
      if (next === level && !opening) return;
      level = next;
      atlas.resize(PLANS[atlas.backend][level]);
      stepper = pace();
      catchUp();
      if (!opening) return;
      opening = false;
      // Los primeros, de golpe; si faltan más, los de `draw`, sin congelar la página.
      const first = Math.min(owed, Math.round(HEAD_START / atlas.plan.dt));
      atlas.step(first);
      owed -= first;
      atlas.draw(1);
    },
    stats: () => ({
      particles: atlas.plan.side ** 2,
      webgpu: Number(atlas.backend === 'webgpu'),
      age,
      growth: twins.growth(),
      owed,
      step: atlas.plan.dt,
    }),
    dispose() {
      disposed = true;
      for (const voice of voices) voice.stop();
      voices = [];
      atlas.dispose();
      device?.dispose();
      plate.dispose();
      for (const object of [pivot, ...bones, ...bobs, ...trails]) object.dispose();
      strings.removeFromParent();
      ghosts.removeFromParent();
      ghosts.dispose();
      for (const resource of [ball, bone, nail, wires, wireMaterial, ghostMaterial])
        resource.dispose();
    },
  };
}
