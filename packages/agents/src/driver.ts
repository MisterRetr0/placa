/**
 * Carros que aprenden una pista :D
 *
 * Cada carro ve el mundo con siete rayos (distancia a la orilla) y su propia
 * velocidad. La red responde con la velocidad de cada rueda: tracción
 * diferencial, igual que en el laboratorio de carros : )
 */
import { createRng, type Rng } from '@placa/core';
import { Network, nextGeneration, randomWeights, type Shape } from './network.js';

export const RAY_ANGLES = [-1.3, -0.75, -0.35, 0, 0.35, 0.75, 1.3] as const;
export const RAY_RANGE = 5;
export const DRIVER_DT = 1 / 60;
export const DRIVER_EPISODE_SECONDS = 40;
const POINTS = 260;
const CAR_TRACK = 0.5;

/** Pista cerrada: un círculo deformado con armónicos al azar. */
export class Track {
  readonly x = new Float32Array(POINTS);
  readonly z = new Float32Array(POINTS);
  readonly halfWidth = 0.95;
  readonly count = POINTS;
  readonly length: number;

  constructor(seed: number) {
    const rng = createRng(seed);
    const waves = [2, 3, 4, 5].map((n) => ({
      n,
      amp: ((rng() * 0.5 + 0.5) * 0.42) / n,
      phase: rng() * Math.PI * 2,
    }));
    for (let i = 0; i < POINTS; i++) {
      const a = (i / POINTS) * Math.PI * 2;
      const r = 7.5 * (1 + waves.reduce((sum, w) => sum + w.amp * Math.sin(w.n * a + w.phase), 0));
      this.x[i] = Math.cos(a) * r * 1.25;
      this.z[i] = -Math.sin(a) * r;
    }
    let total = 0;
    for (let i = 0; i < POINTS; i++) {
      const j = (i + 1) % POINTS;
      total += Math.hypot(this.x[j] - this.x[i], this.z[j] - this.z[i]);
    }
    this.length = total;
  }

  /** Punto de la línea central más cercano, buscando alrededor de `hint`. */
  nearest(x: number, z: number, hint: number, reach = 12): { index: number; distance: number } {
    let index = hint;
    let best = Infinity;
    for (let o = -reach; o <= reach; o++) {
      const i = (hint + o + POINTS) % POINTS;
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < best) {
        best = d;
        index = i;
      }
    }
    return { index, distance: Math.sqrt(best) };
  }

  /** Rumbo de la pista en un punto. */
  headingAt(i: number): number {
    const j = (i + 1) % POINTS;
    return Math.atan2(-(this.z[j] - this.z[i]), this.x[j] - this.x[i]);
  }
}

export interface DriverWorld {
  gravity: number;
  grip: number;
  topSpeed: number;
}

export const DRIVER_SHAPE: Shape = { inputs: RAY_ANGLES.length + 1, hidden: 8, outputs: 2 };

/** El carro sin conductor: mira, recibe órdenes y rueda. */
export class DriverBody {
  x: number;
  z: number;
  heading: number;
  left = 0;
  right = 0;
  alive = true;
  /** Puntos de pista recorridos; puede superar una vuelta. */
  progress = 0;
  time = 0;
  readonly rays = new Float32Array(RAY_ANGLES.length);
  private index = 0;
  private lastGain = 0;
  private readonly senses = new Float32Array(DRIVER_SHAPE.inputs);

  constructor(private readonly track: Track) {
    this.x = track.x[0];
    this.z = track.z[0];
    this.heading = track.headingAt(0);
  }

  private look(): void {
    const { track } = this;
    RAY_ANGLES.forEach((angle, r) => {
      const a = this.heading + angle;
      const dx = Math.cos(a);
      const dz = -Math.sin(a);
      let hint = this.index;
      let d = 0;
      // Marcha por la distancia libre: pasos largos lejos de la orilla, cortos cerca :o
      while (d < RAY_RANGE) {
        const near = track.nearest(this.x + dx * d, this.z + dz * d, hint, 8);
        hint = near.index;
        const room = track.halfWidth - near.distance;
        if (room < 0.03) break;
        d += Math.max(room, 0.06);
      }
      this.rays[r] = Math.min(d, RAY_RANGE);
    });
  }

  /** Rayos y velocidad, escalados. El arreglo se reutiliza. */
  sense(world: DriverWorld): Float32Array {
    this.look();
    const s = this.senses;
    this.rays.forEach((d, i) => (s[i] = (d / RAY_RANGE) * 2 - 1));
    s[RAY_ANGLES.length] = (this.left + this.right) / 2 / world.topSpeed;
    return s;
  }

  /** Avanza `DRIVER_DT` segundos. Cada rueda va de -1 (parada) a 1 (velocidad máxima). */
  drive(world: DriverWorld, left: number, right: number): void {
    if (!this.alive) return;
    const dt = DRIVER_DT;

    // El motor no es mágico: la aceleración también sale del agarre : )
    const grip = world.grip * world.gravity;
    const wheel = (now: number, want: number) =>
      now + Math.max(-grip * dt, Math.min(grip * dt, want - now));
    this.left = wheel(this.left, ((left + 1) / 2) * world.topSpeed);
    this.right = wheel(this.right, ((right + 1) / 2) * world.topSpeed);

    const v = (this.left + this.right) / 2;
    let w = (this.right - this.left) / CAR_TRACK;
    // Curva demasiado rápida para el agarre: se va de frente :C
    const limit = grip / Math.max(v, 0.05);
    w = Math.max(-limit, Math.min(limit, w));
    this.heading += w * dt;
    this.x += v * Math.cos(this.heading) * dt;
    this.z -= v * Math.sin(this.heading) * dt;
    this.time += dt;

    const near = this.track.nearest(this.x, this.z, this.index);
    let delta = near.index - this.index;
    if (delta > POINTS / 2) delta -= POINTS;
    if (delta < -POINTS / 2) delta += POINTS;
    this.progress += delta;
    if (delta > 0) this.lastGain = this.time;
    this.index = near.index;

    const stuck = this.time - this.lastGain > 1.5;
    if (near.distance > this.track.halfWidth || stuck || this.progress < -4) this.alive = false;
  }

  get laps(): number {
    return this.progress / POINTS;
  }
}

/** Un carro con su cerebro. */
export class DriverCar extends DriverBody {
  constructor(
    readonly brain: Network,
    track: Track,
  ) {
    super(track);
  }

  step(world: DriverWorld): void {
    if (!this.alive) return;
    const out = this.brain.think(this.sense(world));
    this.drive(world, out[0], out[1]);
  }
}

/** Autoescuela evolutiva :D */
export class DrivingSchool {
  generation = 0;
  best = 0;
  readonly history: number[] = [];
  cars: DriverCar[] = [];
  track: Track;
  private readonly rng: Rng;

  constructor(
    public size: number,
    public mutation: number,
    public world: DriverWorld,
    trackSeed: number,
    seed = 11,
  ) {
    this.rng = createRng(seed);
    this.track = new Track(trackSeed);
    this.enroll(Array.from({ length: size }, () => randomWeights(DRIVER_SHAPE, this.rng)));
  }

  private enroll(genomes: Float32Array[]): void {
    this.cars = genomes.map((w) => new DriverCar(new Network(DRIVER_SHAPE, w), this.track));
  }

  /** Cambia de pista sin olvidar: ¿aprendieron a manejar o se la memorizaron? :o */
  changeTrack(seed: number): void {
    this.track = new Track(seed);
    this.enroll(this.cars.map((c) => c.brain.weights));
  }

  /** Mejor carro vivo, o el que más lejos llegó. */
  leader(): DriverCar {
    const alive = this.cars.filter((c) => c.alive);
    return (alive.length ? alive : this.cars).reduce((a, b) => (b.progress > a.progress ? b : a));
  }

  step(): boolean {
    let active = false;
    for (const car of this.cars) {
      car.step(this.world);
      if (car.alive && car.time < DRIVER_EPISODE_SECONDS) active = true;
    }
    if (active) return false;
    const scored = this.cars.map((c) => ({ weights: c.brain.weights, fitness: c.laps }));
    this.best = Math.max(...scored.map((s) => s.fitness));
    this.history.push(this.best);
    this.generation++;
    this.enroll(nextGeneration(scored, this.size, this.mutation, this.rng));
    return true;
  }

  train(generations: number): void {
    const target = this.generation + generations;
    while (this.generation < target) this.step();
  }
}
