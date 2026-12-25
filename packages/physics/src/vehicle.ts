/**
 * Carro de tracción diferencial en 3D :D
 *
 * Dos modelos corren a la vez:
 *  - ideal: la cinemática diferencial de libro (las ruedas nunca resbalan).
 *  - real:  cuerpo rígido con suspensión, peso por rueda y fricción de Coulomb.
 * La distancia entre ambos es la lección :o
 *
 * Ejes: x adelante, y arriba, z a la derecha.
 *
 * Aproximación: ruedas y suelo se tocan en un punto; el chasis volcado, en las esquinas, los
 * cantos de las ruedas y la masa alta. Entre esos puntos una colina puede asomarse :C
 */
import type { Simulation } from '@placa/core';

type Vec3 = [number, number, number];
type Quat = [number, number, number, number];
/** Un valor por apoyo: ruedas izquierda y derecha, y ruedas locas delantera y trasera. */
type Four = [number, number, number, number];

// Todo escribe en `out` en vez de crear arreglos: el paso no pide memoria : )
const add = (out: Vec3, a: Vec3, b: Vec3): Vec3 => set(out, a[0] + b[0], a[1] + b[1], a[2] + b[2]);
const sub = (out: Vec3, a: Vec3, b: Vec3): Vec3 => set(out, a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const scale = (out: Vec3, a: Vec3, s: number): Vec3 => set(out, a[0] * s, a[1] * s, a[2] * s);
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (out: Vec3, a: Vec3, b: Vec3): Vec3 =>
  set(out, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
const unit = (out: Vec3, a: Vec3): Vec3 =>
  scale(out, a, 1 / Math.max(Math.hypot(a[0], a[1], a[2]), 1e-9));

function set(out: Vec3, x: number, y: number, z: number): Vec3 {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}

const vec = (): Vec3 => [0, 0, 0];

/** Gira `v` con el cuaternión (x, y, z, w). `out` puede ser el mismo `v`. */
function rotate(out: Vec3, x: number, y: number, z: number, w: number, v: Vec3): Vec3 {
  const tx = (y * v[2] - z * v[1]) * 2;
  const ty = (z * v[0] - x * v[2]) * 2;
  const tz = (x * v[1] - y * v[0]) * 2;
  return set(
    out,
    v[0] + tx * w + (y * tz - z * ty),
    v[1] + ty * w + (z * tx - x * tz),
    v[2] + tz * w + (x * ty - y * tx),
  );
}

/** Propiedades del suelo. */
export interface Ground {
  name: string;
  /** Coeficiente de fricción de Coulomb. */
  mu: number;
  /** Resistencia a la rodadura. */
  rolling: number;
  /** Altura de la rugosidad fina (m). */
  roughness: number;
}

/** Valores típicos y aproximados: sirven para comparar, no para certificar llantas :C */
export const GROUNDS: readonly Ground[] = [
  { name: 'Asfalto', mu: 0.9, rolling: 0.012, roughness: 0.002 },
  { name: 'Hielo', mu: 0.08, rolling: 0.004, roughness: 0 },
  { name: 'Arena', mu: 0.5, rolling: 0.12, roughness: 0.02 },
  { name: 'Lodo', mu: 0.3, rolling: 0.18, roughness: 0.012 },
  { name: 'Regolito', mu: 0.7, rolling: 0.05, roughness: 0.045 },
];

export interface VehicleSettings {
  gravity: number;
  ground: Ground;
  /** Amplitud de las colinas (m). */
  relief: number;
  /** Velocidad de rueda pedida (m/s), izquierda y derecha. */
  left: number;
  right: number;
  /** Centro de masa respecto al eje motriz: adelante y altura (m). */
  comForward: number;
  comHeight: number;
  mass: number;
}

export interface Pose {
  x: number;
  z: number;
  heading: number;
}

/** Cinemática diferencial ideal, integrada con el rumbo a medio paso : ) */
export function stepIdeal(
  pose: Pose,
  left: number,
  right: number,
  track: number,
  dt: number,
): void {
  const v = (left + right) / 2;
  const w = (right - left) / track;
  const mid = pose.heading + (w * dt) / 2;
  pose.x += v * Math.cos(mid) * dt;
  pose.z -= v * Math.sin(mid) * dt;
  pose.heading += w * dt;
}

export const TRACK_WIDTH = 0.7;
export const WHEEL_RADIUS = 0.2;
export const SUSPENSION = 0.38; // rueda + resorte sin carga
const SPRING = 5200;
const DAMPER = 260;

/** Puntos de apoyo: rueda izquierda, derecha, y dos ruedas locas (delante y detrás). */
const SUPPORTS: readonly Vec3[] = [
  [0, 0, -TRACK_WIDTH / 2],
  [0, 0, TRACK_WIDTH / 2],
  [0.45, 0, 0],
  [-0.45, 0, 0],
];

/** Esquinas del chasis: para cuando la cosa termina patas arriba :C */
const CORNERS: readonly Vec3[] = [-0.5, 0.5].flatMap((x) =>
  [-0.06, 0.24].flatMap((y) => [-0.26, 0.26].map((z): Vec3 => [x, y, z])),
);

const UP: Vec3 = [0, 1, 0];
const AHEAD: Vec3 = [1, 0, 0];

/**
 * Cantos de las ruedas, por si cae de lado. Derecho y en terreno normal no tocan nada.
 */
const RIMS: readonly Vec3[] = [-1, 1].map((side): Vec3 => [0, -0.1, side * 0.4]);
/** Por encima de esta altura (m) la masa asoma del chasis y también puede tocar el suelo. */
const CHASSIS_TOP = 0.24;

export class Vehicle implements Simulation {
  position: Vec3 = [0, 0.4, 0];
  /** Cuaternión x, y, z, w. */
  orientation: Quat = [0, 0, 0, 1];
  velocity: Vec3 = [0, 0, 0];
  spin: Vec3 = [0, 0, 0];
  /** Carga normal por apoyo (N). */
  readonly load: Four = [0, 0, 0, 0];
  /** Deslizamiento de cada rueda motriz (m/s). */
  readonly slip: [number, number] = [0, 0];
  readonly travel: Four = [0, 0, 0, 0];
  readonly ideal: Pose = { x: 0, z: 0, heading: 0 };

  constructor(public settings: VehicleSettings) {
    this.reset();
  }

  reset(): void {
    this.position = [0, this.height(0, 0) + SUSPENSION + this.settings.comHeight, 0];
    this.orientation = [0, 0, 0, 1];
    this.velocity = [0, 0, 0];
    this.spin = [0, 0, 0];
    Object.assign(this.ideal, { x: 0, z: 0, heading: 0 });
  }

  /** Vuelve a poner el ideal donde está el carro, para comparar otra vez desde cero : ) */
  syncIdeal(): void {
    const [x, , z] = this.pointToWorld([0, 0, 0]);
    const [ax, , az] = this.toWorld(AHEAD);
    Object.assign(this.ideal, { x, z, heading: Math.atan2(-az, ax) });
  }

  /**
   * Cambia suelo y amplitud de las colinas (m) en marcha. El carro sube o baja con el terreno
   * que tiene debajo: si no, quedaría enterrado y saldría disparado :o
   */
  setTerrain(ground: Ground, relief: number): void {
    const [x, , z] = this.position;
    const before = this.height(x, z);
    this.settings.ground = ground;
    this.settings.relief = relief;
    this.position[1] += this.height(x, z) - before;
  }

  /**
   * Mueve el centro de masa (m, respecto al eje motriz) sin teletransportar el chasis: la carga
   * se corre por dentro y el cuerpo se queda donde estaba.
   */
  setCenter(comForward: number, comHeight: number): void {
    const s = this.settings;
    const shift = this.toWorld([comForward - s.comForward, comHeight - s.comHeight, 0]);
    add(this.position, this.position, shift);
    s.comForward = comForward;
    s.comHeight = comHeight;
  }

  /** Altura del terreno: colinas suaves más rugosidad fina. */
  height(x: number, z: number): number {
    const { relief, ground } = this.settings;
    // La zona de salida es plana, por cortesía : )
    const fade = Math.min(1, (x * x + z * z) / 9);
    const hills =
      Math.sin(x * 0.55) * Math.cos(z * 0.47) * 0.5 + Math.sin(x * 0.23 + z * 0.31 + 1) * 0.5;
    const rough = Math.sin(x * 7.1 + 1.3 * z) * Math.sin(z * 6.3 - 0.7 * x);
    return (relief * hills + ground.roughness * rough) * fade;
  }

  private normal(out: Vec3, x: number, z: number): Vec3 {
    const e = 0.02;
    set(
      out,
      this.height(x - e, z) - this.height(x + e, z),
      2 * e,
      this.height(x, z - e) - this.height(x, z + e),
    );
    return unit(out, out);
  }

  /** Lleva un vector del carro al mundo. Con `out` no pide memoria. */
  toWorld(v: Vec3, out: Vec3 = vec()): Vec3 {
    const [x, y, z, w] = this.orientation;
    return rotate(out, x, y, z, w, v);
  }

  private toBody(out: Vec3, v: Vec3): Vec3 {
    const [x, y, z, w] = this.orientation;
    return rotate(out, -x, -y, -z, w, v);
  }

  /** Posición en el mundo de un punto dado en coordenadas del chasis. */
  pointToWorld(geometric: Vec3, out: Vec3 = vec()): Vec3 {
    const { comForward, comHeight } = this.settings;
    set(out, geometric[0] - comForward, geometric[1] - comHeight, geometric[2]);
    return add(out, this.position, this.toWorld(out, out));
  }

  /** Coseno de la inclinación: 1 derecho, 0 de lado, -1 volcado :o */
  get upright(): number {
    const [x, , z] = this.orientation;
    return 1 - 2 * (x * x + z * z);
  }

  /** Giro real alrededor de la vertical (rad/s). */
  get yawRate(): number {
    return this.spin[1];
  }

  /** Borradores del paso, reservados una sola vez. */
  private readonly work = {
    up: vec(),
    forward: vec(),
    force: vec(),
    torque: vec(),
    mount: vec(),
    contact: vec(),
    normal: vec(),
    speed: vec(),
    ahead: vec(),
    side: vec(),
    push: vec(),
    other: vec(),
    arm: vec(),
  };

  /** Aplica la fuerza `f` (N) en el punto `at` del mundo. */
  private push(at: Vec3, f: Vec3): void {
    const { force, torque, arm } = this.work;
    add(force, force, f);
    add(torque, torque, cross(arm, sub(arm, at, this.position), f));
  }

  /** Velocidad (m/s) del punto `at` del cuerpo, escrita en `out`. */
  private speedAt(out: Vec3, at: Vec3): Vec3 {
    sub(out, at, this.position);
    return add(out, this.velocity, cross(out, this.spin, out));
  }

  step(dt: number): void {
    const { gravity, ground, mass, left, right } = this.settings;
    const w = this.work;
    const up = this.toWorld(UP, w.up);
    const forward = this.toWorld(AHEAD, w.forward);
    set(w.force, 0, -mass * gravity, 0);
    set(w.torque, 0, 0, 0);

    for (let i = 0; i < SUPPORTS.length; i++) {
      const mount = this.pointToWorld(SUPPORTS[i], w.mount);
      this.load[i] = 0;
      this.travel[i] = 0;
      if (i < 2) this.slip[i] = 0;
      if (up[1] < 0.25) continue; // ya no apoya las ruedas :C

      const reach = (mount[1] - this.height(mount[0], mount[2])) / up[1];
      const compression = SUSPENSION - reach;
      if (compression <= 0) continue;

      const contact = add(w.contact, mount, scale(w.contact, up, -reach));
      const n = this.normal(w.normal, contact[0], contact[2]);
      const v = this.speedAt(w.speed, contact);
      const N = Math.max(0, SPRING * compression - DAMPER * dot(v, n));
      this.load[i] = N;
      this.travel[i] = compression;
      this.push(contact, scale(w.push, n, N));

      const f = unit(w.ahead, sub(w.ahead, forward, scale(w.ahead, n, dot(forward, n))));
      const side = cross(w.side, f, n);
      const along = dot(v, f);
      const across = dot(v, side);
      const planar = Math.hypot(along, across);
      if (planar > 1e-6) {
        const drag = -ground.rolling * N * Math.tanh(planar / 0.05);
        add(w.push, scale(w.push, f, along), scale(w.other, side, across));
        this.push(contact, scale(w.push, w.push, drag / planar));
      }

      if (i < 2) {
        // Círculo de fricción: empujar y girar gastan del mismo agarre :o
        const slipLong = along - (i === 0 ? left : right);
        const slipNorm = Math.hypot(slipLong, across);
        this.slip[i] = slipNorm;
        if (slipNorm > 1e-9) {
          const grip = (-ground.mu * N * Math.tanh(slipNorm / 0.06)) / slipNorm;
          add(w.push, scale(w.push, f, slipLong * grip), scale(w.other, side, across * grip));
          this.push(contact, w.push);
        }
      }
    }

    for (const corner of CORNERS) this.touch(corner);
    for (const rim of RIMS) this.touch(rim);
    const { comForward, comHeight } = this.settings;
    if (comHeight > CHASSIS_TOP) this.touch(set(w.other, comForward, comHeight, 0));

    // Euler semi-implícito: primero velocidad, luego posición : )
    add(this.velocity, this.velocity, scale(w.push, w.force, dt / mass));
    add(this.position, this.position, scale(w.push, this.velocity, dt));

    const ix = mass * 0.09;
    const iy = mass * 0.14;
    const iz = mass * 0.12;
    const wb = this.toBody(w.speed, this.spin);
    const tb = this.toBody(w.push, w.torque);
    const Lb = set(w.other, wb[0] * ix, wb[1] * iy, wb[2] * iz);
    const net = sub(w.other, tb, cross(w.other, wb, Lb));
    set(
      w.other,
      wb[0] + (net[0] / ix) * dt,
      wb[1] + (net[1] / iy) * dt,
      wb[2] + (net[2] / iz) * dt,
    );
    this.toWorld(w.other, this.spin);

    const q = this.orientation;
    const [x, y, z, s] = q;
    const half = dt / 2;
    const a = this.spin[0] * half;
    const b = this.spin[1] * half;
    const c = this.spin[2] * half;
    const qx = x + a * s + b * z - c * y;
    const qy = y + b * s + c * x - a * z;
    const qz = z + c * s + a * y - b * x;
    const qs = s - a * x - b * y - c * z;
    const len = Math.hypot(qx, qy, qz, qs);
    q[0] = qx / len;
    q[1] = qy / len;
    q[2] = qz / len;
    q[3] = qs / len;

    stepIdeal(this.ideal, left, right, TRACK_WIDTH, dt);
  }

  /**
   * Cargas en N, deslizamientos en m/s, giros en rad/s, `upright` como coseno de la
   * inclinación y `separation`, los metros entre el carro y la cinemática ideal.
   */
  measure(): Record<string, number> {
    const [x, , z] = this.pointToWorld([0, 0, 0]);
    const [load0, load1, load2, load3] = this.load;
    return {
      x,
      z,
      upright: this.upright,
      yawRate: this.yawRate,
      idealYawRate: (this.settings.right - this.settings.left) / TRACK_WIDTH,
      slipLeft: this.slip[0],
      slipRight: this.slip[1],
      loadLeft: load0,
      loadRight: load1,
      loadFront: load2,
      loadRear: load3,
      separation: Math.hypot(x - this.ideal.x, z - this.ideal.z),
    };
  }

  /** Contacto duro de un punto del cuerpo contra el suelo. */
  private touch(point: Vec3): void {
    const w = this.work;
    const p = this.pointToWorld(point, w.mount);
    const depth = this.height(p[0], p[2]) - p[1];
    if (depth <= 0) return;
    const v = this.speedAt(w.speed, p);
    const N = Math.max(0, 9000 * depth - 220 * v[1]);
    const planar = Math.hypot(v[0], v[2]);
    const grip = planar > 1e-6 ? (-0.45 * N * Math.tanh(planar / 0.08)) / planar : 0;
    this.push(p, set(w.push, v[0] * grip, N, v[2] * grip));
  }
}
