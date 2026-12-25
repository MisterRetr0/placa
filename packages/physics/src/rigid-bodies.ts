/**
 * Cuerpos rígidos que chocan, con Rapier en WebAssembly :D
 *
 * El motor se pide con `import()` la primera vez que se crea un mundo, así que quien no lo
 * usa no lo descarga. Se usa la variante determinista de Rapier: la misma secuencia de
 * llamadas da los mismos números en cualquier equipo.
 *
 * Un golpe es un cambio brusco de velocidad que la gravedad no explica. Un choque entre dos
 * cuerpos cuenta un golpe en cada uno.
 *
 * Aproximaciones: Rapier calcula en 32 bits y resuelve los contactos como resortes muy
 * duros e iterados, así que el rebote y la energía tienen un error de unos pocos puntos.
 * La resistencia a rodar es un freno angular, no una ley de contacto :C
 */
import type * as Rapier from '@dimforge/rapier3d-deterministic-compat';
import type { Rng, Simulation } from '@placa/core';
import {
  massProperties,
  RIGID_MATERIALS,
  SHAPE_PARTS,
  type MassProperties,
  type Quat,
  type RigidMaterialId,
  type RigidShape,
  type Vec3,
} from './rigid-shapes.js';

export interface BodySpec {
  readonly shape: RigidShape;
  readonly material: RigidMaterialId;
  /** Medio ancho aproximado, en m. */
  readonly size: number;
  /** Cuánto se descentra el centro de masa, de 0 a 0.8. */
  readonly offset?: number;
  /** Del centro geométrico, en m. */
  readonly position: Vec3;
  /** Del centro de masa, en m/s. */
  readonly velocity?: Vec3;
  /** Velocidad angular, en rad/s. */
  readonly spin?: Vec3;
  /** Cuaternión unitario. Sin él, sale al azar. */
  readonly rotation?: Quat;
}

export interface RigidBodyState {
  /** Único y creciente: el menor es el más antiguo. */
  readonly id: number;
  readonly shape: RigidShape;
  readonly material: RigidMaterialId;
  readonly size: number;
  readonly offset: number;
  readonly mass: MassProperties;
  /** Centro de masa, en m. */
  readonly position: [number, number, number];
  readonly rotation: [number, number, number, number];
  /** m/s. */
  readonly velocity: [number, number, number];
  /** rad/s, en ejes del mundo. */
  readonly spin: [number, number, number];
}

export interface Impact {
  readonly body: RigidBodyState;
  /** Cambio brusco de velocidad, en m/s. */
  readonly speed: number;
  /** Masa por ese cambio, en kg·m/s. */
  readonly impulse: number;
}

export interface RigidWorldOptions {
  /** Azar para la orientación de los cuerpos que no la traen. */
  rng: Rng;
  /** m/s², hacia −y. Por defecto 9.81. */
  gravity?: number;
  /** Medio lado de la bandeja, en m. 0 (por defecto) es sin suelo ni paredes. */
  tray?: number;
  /** Cuerpos a la vez; uno más saca al más antiguo. Por defecto 60. */
  limit?: number;
  /** Freno del giro, en 1/s. Por defecto 0. */
  rollingDamping?: number;
  /** Rebote y roce para todos, en vez de los de cada material: para probar. */
  surface?: { restitution: number; friction: number };
}

/** Cambio de velocidad desde el que algo cuenta como golpe, en m/s. */
const HIT_SPEED = 0.35;
/** Un mismo choque puede durar varios pasos: se cuenta una vez, en s. */
const HIT_GAP = 0.1;
/** Grosor del suelo y de las paredes, en m: delgados, un cuerpo rápido podría cruzarlos. */
const SLAB = 0.5;
/** Alto de las paredes, en m. */
const WALL = 6;

interface Entry {
  readonly state: RigidBodyState;
  readonly body: Rapier.RigidBody;
  lastHit: number;
}

let engine: Promise<typeof Rapier> | undefined;

/** Carga Rapier una sola vez. Si falla, el siguiente intento vuelve a pedirlo. */
function loadEngine(): Promise<typeof Rapier> {
  engine ??= import('@dimforge/rapier3d-deterministic-compat')
    .then(async (rapier) => {
      await rapier.init();
      return rapier;
    })
    .catch((error: unknown) => {
      engine = undefined;
      throw error;
    });
  return engine;
}

export async function createRigidWorld(options: RigidWorldOptions): Promise<RigidWorld> {
  return new RigidWorld(await loadEngine(), options);
}

export class RigidWorld implements Simulation {
  /** Se llama en el mismo paso del golpe. */
  onImpact: ((impact: Impact) => void) | undefined;
  private readonly world: Rapier.World;
  private readonly entries: Entry[] = [];
  private readonly gravity: number;
  private capacity: number;
  private nextId = 1;
  private time = 0;
  private hits = 0;

  /** Usa `createRigidWorld`, que carga el motor. */
  constructor(
    private readonly rapier: typeof Rapier,
    private readonly options: RigidWorldOptions,
  ) {
    const { gravity = 9.81, tray = 0, limit = 60 } = options;
    this.gravity = gravity;
    this.capacity = Math.max(1, Math.floor(limit));
    this.world = new rapier.World({ x: 0, y: -gravity, z: 0 });
    if (tray > 0) this.buildTray(tray);
  }

  get bodies(): readonly RigidBodyState[] {
    return this.entries.map((entry) => entry.state);
  }

  /** Golpes desde que empezó, o desde `resetHits`. */
  get impacts(): number {
    return this.hits;
  }

  get limit(): number {
    return this.capacity;
  }

  set limit(value: number) {
    this.capacity = Math.max(1, Math.floor(value));
    while (this.entries.length > this.capacity) this.removeAt(0);
  }

  add(spec: BodySpec): RigidBodyState {
    const { shape, material, size, offset = 0, position } = spec;
    const mass = massProperties(shape, material, size, offset);
    const rotation = spec.rotation ?? this.randomRotation();
    const velocity = spec.velocity ?? [0, 0, 0];
    const spin = spec.spin ?? [0, 0, 0];
    while (this.entries.length >= this.capacity) this.removeAt(0);

    const { RigidBodyDesc, ColliderDesc, CoefficientCombineRule } = this.rapier;
    const [px, py, pz] = position;
    const [x, y, z, w] = rotation;
    const [cx, cy, cz] = mass.center;
    const [ix, iy, iz] = mass.inertia;
    const body = this.world.createRigidBody(
      RigidBodyDesc.dynamic()
        .setTranslation(px, py, pz)
        .setRotation({ x, y, z, w })
        .setLinvel(velocity[0], velocity[1], velocity[2])
        .setAngvel({ x: spin[0], y: spin[1], z: spin[2] })
        .setAngularDamping(this.options.rollingDamping ?? 0)
        .setCcdEnabled(true)
        .setAdditionalMassProperties(
          mass.mass,
          { x: cx, y: cy, z: cz },
          { x: ix, y: iy, z: iz },
          { x: 0, y: 0, z: 0, w: 1 },
        ),
    );
    const { restitution, friction } = this.options.surface ?? RIGID_MATERIALS[material];
    for (const part of SHAPE_PARTS[shape]) {
      const collider =
        part.kind === 'ball'
          ? ColliderDesc.ball(part.radius * size)
          : part.kind === 'cylinder'
            ? ColliderDesc.cylinder(part.halfHeight * size, part.radius * size)
            : ColliderDesc.cuboid(part.half[0] * size, part.half[1] * size, part.half[2] * size);
      this.world.createCollider(
        collider
          .setTranslation(part.at[0] * size, part.at[1] * size, part.at[2] * size)
          .setDensity(0) // la masa va entera en el cuerpo
          .setRestitution(restitution)
          .setRestitutionCombineRule(CoefficientCombineRule.Average)
          .setFriction(friction),
        body,
      );
    }
    const state: RigidBodyState = {
      id: this.nextId++,
      shape,
      material,
      size,
      offset,
      mass,
      position: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      velocity: [...velocity],
      spin: [...spin],
    };
    const entry: Entry = { state, body, lastHit: -Infinity };
    this.entries.push(entry);
    // `worldCom` no está al día hasta el primer paso: se calcula aquí : )
    const [rx, ry, rz] = rotate(rotation, mass.center);
    state.position.splice(0, 3, px + rx, py + ry, pz + rz);
    state.rotation.splice(0, 4, ...rotation);
    return state;
  }

  clear(): void {
    while (this.entries.length > 0) this.removeAt(this.entries.length - 1);
  }

  resetHits(): void {
    this.hits = 0;
  }

  step(dt: number): void {
    this.world.timestep = dt;
    this.world.step();
    this.time += dt;
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const entry = this.entries[i];
      const { state, body } = entry;
      const v = body.linvel();
      const [ox, oy, oz] = state.velocity;
      // Lo que no explica la gravedad solo pudo ser un contacto.
      const speed = Math.hypot(v.x - ox, v.y - oy + this.gravity * dt, v.z - oz);
      this.read(entry);
      if (state.position[1] < -WALL) {
        this.removeAt(i); // se salió de la bandeja: no vuelve
        continue;
      }
      if (speed < HIT_SPEED || this.time - entry.lastHit < HIT_GAP) continue;
      entry.lastHit = this.time;
      this.hits += 1;
      this.onImpact?.({ body: state, speed, impulse: speed * state.mass.mass });
    }
  }

  /** Energías en J, momento lineal en kg·m/s. La potencial se cuenta desde y = 0. */
  measure(): Record<string, number> {
    let kinetic = 0;
    let potential = 0;
    const momentum = [0, 0, 0];
    for (const { state } of this.entries) {
      const { mass, inertia } = state.mass;
      const [x, y, z, w] = state.rotation;
      const local = rotate([-x, -y, -z, w], state.spin);
      for (let k = 0; k < 3; k++) {
        momentum[k] += mass * state.velocity[k];
        kinetic += 0.5 * (mass * state.velocity[k] ** 2 + inertia[k] * local[k] ** 2);
      }
      potential += mass * this.gravity * state.position[1];
    }
    return {
      bodies: this.entries.length,
      kinetic,
      potential,
      energy: kinetic + potential,
      impacts: this.hits,
      momentumX: momentum[0],
      momentumY: momentum[1],
      momentumZ: momentum[2],
    };
  }

  /** Libera la memoria del motor. El mundo ya no se puede usar. */
  dispose(): void {
    this.entries.length = 0;
    this.world.free();
  }

  private read({ state, body }: Entry): void {
    const p = body.worldCom();
    const q = body.rotation();
    const v = body.linvel();
    const s = body.angvel();
    const { position, rotation, velocity, spin } = state;
    position[0] = p.x;
    position[1] = p.y;
    position[2] = p.z;
    rotation[0] = q.x;
    rotation[1] = q.y;
    rotation[2] = q.z;
    rotation[3] = q.w;
    velocity[0] = v.x;
    velocity[1] = v.y;
    velocity[2] = v.z;
    spin[0] = s.x;
    spin[1] = s.y;
    spin[2] = s.z;
  }

  private removeAt(index: number): void {
    const [entry] = this.entries.splice(index, 1);
    if (entry) this.world.removeRigidBody(entry.body);
  }

  private buildTray(half: number): void {
    const { ColliderDesc, CoefficientCombineRule } = this.rapier;
    const reach = half + SLAB;
    const slabs: readonly (readonly [Vec3, Vec3])[] = [
      [
        [reach, SLAB, reach],
        [0, -SLAB, 0],
      ],
      [
        [SLAB, WALL, reach],
        [reach, WALL, 0],
      ],
      [
        [SLAB, WALL, reach],
        [-reach, WALL, 0],
      ],
      [
        [reach, WALL, SLAB],
        [0, WALL, reach],
      ],
      [
        [reach, WALL, SLAB],
        [0, WALL, -reach],
      ],
    ];
    const surface = this.options.surface;
    for (const [[hx, hy, hz], [x, y, z]] of slabs) {
      // Con `Max` y rebote 0, contra la bandeja manda el rebote del cuerpo.
      this.world.createCollider(
        ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(x, y, z)
          .setRestitution(surface?.restitution ?? 0)
          .setRestitutionCombineRule(CoefficientCombineRule.Max)
          .setFriction(surface?.friction ?? 0.6),
      );
    }
  }

  /** Orientación uniforme (Shoemake, 1992). */
  private randomRotation(): Quat {
    const { rng } = this.options;
    const u = rng();
    const a = 2 * Math.PI * rng();
    const b = 2 * Math.PI * rng();
    const s = Math.sqrt(1 - u);
    const t = Math.sqrt(u);
    return [s * Math.sin(a), s * Math.cos(a), t * Math.sin(b), t * Math.cos(b)];
  }
}

/** Gira un vector con un cuaternión unitario. */
function rotate([x, y, z, w]: Quat, [a, b, c]: Vec3): [number, number, number] {
  const tx = 2 * (y * c - z * b);
  const ty = 2 * (z * a - x * c);
  const tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
}
