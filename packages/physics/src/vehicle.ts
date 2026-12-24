/**
 * Carro de tracción diferencial en 3D :D
 *
 * Dos modelos corren a la vez:
 *  - ideal: la cinemática diferencial de libro (las ruedas nunca resbalan).
 *  - real:  cuerpo rígido con suspensión, peso por rueda y fricción de Coulomb.
 * La distancia entre ambos es la lección :o
 *
 * Ejes: x adelante, y arriba, z a la derecha.
 */
type Vec3 = [number, number, number];

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.max(Math.hypot(...a), 1e-9));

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
const SUSPENSION = 0.38; // rueda + resorte sin carga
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

export class Vehicle {
  position: Vec3 = [0, 0.4, 0];
  /** Cuaternión x, y, z, w. */
  orientation: [number, number, number, number] = [0, 0, 0, 1];
  velocity: Vec3 = [0, 0, 0];
  spin: Vec3 = [0, 0, 0];
  /** Carga normal por apoyo (N). */
  readonly load = [0, 0, 0, 0];
  /** Deslizamiento de cada rueda motriz (m/s). */
  readonly slip = [0, 0];
  readonly travel = [0, 0, 0, 0];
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

  private normal(x: number, z: number): Vec3 {
    const e = 0.02;
    return unit([
      this.height(x - e, z) - this.height(x + e, z),
      2 * e,
      this.height(x, z - e) - this.height(x, z + e),
    ]);
  }

  /** Lleva un vector del carro al mundo. */
  toWorld(v: Vec3): Vec3 {
    const [x, y, z, w] = this.orientation;
    const q: Vec3 = [x, y, z];
    const t = scale(cross(q, v), 2);
    return add(add(v, scale(t, w)), cross(q, t));
  }

  private toBody(v: Vec3): Vec3 {
    const [x, y, z, w] = this.orientation;
    const q: Vec3 = [-x, -y, -z];
    const t = scale(cross(q, v), 2);
    return add(add(v, scale(t, w)), cross(q, t));
  }

  /** Posición en el mundo de un punto dado en coordenadas del chasis. */
  pointToWorld(geometric: Vec3): Vec3 {
    const { comForward, comHeight } = this.settings;
    return add(this.position, this.toWorld(sub(geometric, [comForward, comHeight, 0])));
  }

  /** Coseno de la inclinación: 1 derecho, 0 de lado, -1 volcado :o */
  get upright(): number {
    return this.toWorld([0, 1, 0])[1];
  }

  /** Giro real alrededor de la vertical (rad/s). */
  get yawRate(): number {
    return this.spin[1];
  }

  step(dt: number): void {
    const { gravity, ground, mass, left, right } = this.settings;
    const up = this.toWorld([0, 1, 0]);
    const forward = this.toWorld([1, 0, 0]);
    let force: Vec3 = [0, -mass * gravity, 0];
    let torque: Vec3 = [0, 0, 0];

    const push = (at: Vec3, f: Vec3) => {
      force = add(force, f);
      torque = add(torque, cross(sub(at, this.position), f));
    };
    const speedAt = (at: Vec3): Vec3 =>
      add(this.velocity, cross(this.spin, sub(at, this.position)));

    SUPPORTS.forEach((support, i) => {
      const mount = this.pointToWorld(support);
      this.load[i] = 0;
      this.travel[i] = 0;
      if (i < 2) this.slip[i] = 0;
      if (up[1] < 0.25) return; // ya no apoya las ruedas :C

      const reach = (mount[1] - this.height(mount[0], mount[2])) / up[1];
      const compression = SUSPENSION - reach;
      if (compression <= 0) return;

      const contact = add(mount, scale(up, -reach));
      const n = this.normal(contact[0], contact[2]);
      const v = speedAt(contact);
      const N = Math.max(0, SPRING * compression - DAMPER * dot(v, n));
      this.load[i] = N;
      this.travel[i] = compression;
      push(contact, scale(n, N));

      const f = unit(sub(forward, scale(n, dot(forward, n))));
      const side = cross(f, n);
      const along = dot(v, f);
      const across = dot(v, side);
      const planar = Math.hypot(along, across);
      if (planar > 1e-6) {
        const drag = -ground.rolling * N * Math.tanh(planar / 0.05);
        push(contact, scale(add(scale(f, along), scale(side, across)), drag / planar));
      }

      if (i < 2) {
        // Círculo de fricción: empujar y girar gastan del mismo agarre :o
        const slipLong = along - (i === 0 ? left : right);
        const slipNorm = Math.hypot(slipLong, across);
        this.slip[i] = slipNorm;
        if (slipNorm > 1e-9) {
          const grip = (-ground.mu * N * Math.tanh(slipNorm / 0.06)) / slipNorm;
          push(contact, add(scale(f, slipLong * grip), scale(side, across * grip)));
        }
      }
    });

    for (const corner of CORNERS) {
      const p = this.pointToWorld(corner);
      const depth = this.height(p[0], p[2]) - p[1];
      if (depth <= 0) continue;
      const v = speedAt(p);
      const N = Math.max(0, 9000 * depth - 220 * v[1]);
      const planar = Math.hypot(v[0], v[2]);
      const grip = planar > 1e-6 ? (-0.45 * N * Math.tanh(planar / 0.08)) / planar : 0;
      push(p, [v[0] * grip, N, v[2] * grip]);
    }

    // Euler semi-implícito: primero velocidad, luego posición : )
    this.velocity = add(this.velocity, scale(force, dt / mass));
    this.position = add(this.position, scale(this.velocity, dt));

    const inertia: Vec3 = [mass * 0.09, mass * 0.14, mass * 0.12];
    const wb = this.toBody(this.spin);
    const tb = this.toBody(torque);
    const Lb: Vec3 = [wb[0] * inertia[0], wb[1] * inertia[1], wb[2] * inertia[2]];
    const net = sub(tb, cross(wb, Lb));
    this.spin = this.toWorld([
      wb[0] + (net[0] / inertia[0]) * dt,
      wb[1] + (net[1] / inertia[1]) * dt,
      wb[2] + (net[2] / inertia[2]) * dt,
    ]);

    const [x, y, z, w] = this.orientation;
    const [a, b, c] = scale(this.spin, dt / 2);
    const q = [
      x + a * w + b * z - c * y,
      y + b * w + c * x - a * z,
      z + c * w + a * y - b * x,
      w - a * x - b * y - c * z,
    ];
    const len = Math.hypot(...q);
    this.orientation = [q[0] / len, q[1] / len, q[2] / len, q[3] / len];

    stepIdeal(this.ideal, left, right, TRACK_WIDTH, dt);
  }
}
