/**
 * Criaturas que aprenden a caminar :D
 *
 * El cuerpo es una red de masas y resortes en 3D (como una tensegridad). Los
 * músculos son resortes que cambian de largo cuando la red neuronal lo ordena.
 * No hay animación: si avanza, es porque encontró cómo empujar el suelo :o
 */
import { createRng, type Rng } from '@placa/core';
import { Network, nextGeneration, randomWeights, type Shape } from './network.js';

export interface Spring {
  a: number;
  b: number;
  rest: number;
  stiffness: number;
  /** Índice del músculo, o -1 si es hueso. */
  muscle: number;
}

/** Plano de construcción compartido por toda una población. */
export interface Anatomy {
  nodes: number;
  feet: number[];
  spine: number[];
  home: Float32Array;
  springs: Spring[];
  muscles: number;
}

export interface WalkerWorld {
  gravity: number;
  friction: number;
}

export const WALKER_DT = 1 / 240;
export const EPISODE_SECONDS = 8;
/** La red decide cada 4 pasos: 60 veces por segundo, con el cuerpo a 240 : ) */
export const DECISION_TICKS = 4;
const NODE_MASS = 0.5;
const CLOCK = 2 * Math.PI * 1.6; // ritmo interno, 1.6 pasos por segundo

/** Arma un cuerpo con `pairs` pares de patas. */
export function buildAnatomy(pairs: number): Anatomy {
  const points: number[] = [];
  const node = (x: number, y: number, z: number) => points.push(x, y, z) / 3 - 1;
  const springs: Spring[] = [];
  let muscles = 0;
  const link = (a: number, b: number, stiffness: number, active = false) => {
    const d = Math.hypot(
      points[a * 3] - points[b * 3],
      points[a * 3 + 1] - points[b * 3 + 1],
      points[a * 3 + 2] - points[b * 3 + 2],
    );
    springs.push({ a, b, rest: d, stiffness, muscle: active ? muscles++ : -1 });
  };

  const BONE = 2600;
  const segments = Array.from({ length: pairs }, (_, i) => {
    const x = (i - (pairs - 1) / 2) * 0.55;
    return {
      x,
      left: node(x, 0.55, -0.2),
      right: node(x, 0.55, 0.2),
      ridge: node(x, 0.82, 0),
    };
  });
  segments.forEach((s, i) => {
    link(s.left, s.right, BONE);
    link(s.left, s.ridge, BONE);
    link(s.right, s.ridge, BONE);
    const t = segments[i + 1];
    if (!t) return;
    for (const a of [s.left, s.right, s.ridge]) {
      for (const b of [t.left, t.right, t.ridge]) link(a, b, BONE);
    }
  });

  const feet: number[] = [];
  segments.forEach((s, i) => {
    const neighbour = segments[i + 1] ?? segments[i - 1];
    for (const side of [-1, 1] as const) {
      const hip = side < 0 ? s.left : s.right;
      const across = side < 0 ? s.right : s.left;
      const along = side < 0 ? neighbour.left : neighbour.right;
      const foot = node(s.x, 0, side * 0.34);
      feet.push(foot);
      link(foot, hip, 1500, true);
      link(foot, along, 1100, true);
      link(foot, across, 1100, true);
      link(foot, s.ridge, 260);
    }
  });

  return {
    nodes: points.length / 3,
    feet,
    spine: segments.map((s) => s.ridge),
    home: Float32Array.from(points),
    springs,
    muscles,
  };
}

export const brainShape = (body: Anatomy): Shape => ({
  inputs: 4 + body.feet.length,
  hidden: 10,
  outputs: body.muscles,
});

/** El cuerpo sin cerebro: siente, recibe órdenes y obedece a la física. */
export class WalkerBody {
  readonly position: Float32Array;
  readonly velocity: Float32Array;
  private readonly force: Float32Array;
  private readonly senses: Float32Array;
  private readonly muscles: Float32Array;
  /** 1 si la pata toca el suelo. */
  readonly touching: Float32Array;
  protected tick = 0;

  constructor(readonly body: Anatomy) {
    const n = body.nodes * 3;
    this.position = body.home.slice();
    this.velocity = new Float32Array(n);
    this.force = new Float32Array(n);
    this.senses = new Float32Array(brainShape(body).inputs);
    this.muscles = new Float32Array(body.muscles);
    this.touching = new Float32Array(body.feet.length);
  }

  /** Lo que percibe ahora. El arreglo se reutiliza. */
  sense(): Float32Array {
    const time = this.tick * WALKER_DT;
    const s = this.senses;
    s[0] = Math.sin(CLOCK * time);
    s[1] = Math.cos(CLOCK * time);
    s[2] = (this.height() - 0.8) * 3;
    s[3] = this.pitch() * 3;
    for (let i = 0; i < this.touching.length; i++) s[4 + i] = this.touching[i];
    return s;
  }

  /** Orden para cada músculo, de -1 a 1. La siguen con retraso, como los de verdad : ) */
  command(out: ArrayLike<number>): void {
    for (let i = 0; i < out.length; i++) this.muscles[i] += (out[i] - this.muscles[i]) * 0.35;
  }

  /** Avanza la física `WALKER_DT` segundos con la última orden. */
  advance(world: WalkerWorld): void {
    const { body, position: p, velocity: v, force: f } = this;
    this.tick++;

    for (let i = 0; i < body.nodes; i++) {
      f[i * 3] = 0;
      f[i * 3 + 1] = -NODE_MASS * world.gravity;
      f[i * 3 + 2] = 0;
    }
    for (const s of body.springs) {
      const a = s.a * 3;
      const b = s.b * 3;
      const dx = p[b] - p[a];
      const dy = p[b + 1] - p[a + 1];
      const dz = p[b + 2] - p[a + 2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const rest = s.muscle < 0 ? s.rest : s.rest * (1 + 0.24 * this.muscles[s.muscle]);
      const rate =
        ((v[b] - v[a]) * dx + (v[b + 1] - v[a + 1]) * dy + (v[b + 2] - v[a + 2]) * dz) / len;
      const pull = (s.stiffness * (len - rest) + 14 * rate) / len;
      f[a] += pull * dx;
      f[a + 1] += pull * dy;
      f[a + 2] += pull * dz;
      f[b] -= pull * dx;
      f[b + 1] -= pull * dy;
      f[b + 2] -= pull * dz;
    }

    for (let i = 0; i < body.nodes; i++) {
      const k = i * 3;
      // Contacto con el suelo y=0: empuje normal más fricción de Coulomb.
      if (p[k + 1] < 0) {
        const N = Math.max(0, -9000 * p[k + 1] - 60 * v[k + 1]);
        const slide = Math.hypot(v[k], v[k + 2]);
        const grip = slide > 1e-6 ? (world.friction * N * Math.tanh(slide / 0.05)) / slide : 0;
        f[k] -= grip * v[k];
        f[k + 1] += N;
        f[k + 2] -= grip * v[k + 2];
      }
      const h = WALKER_DT / NODE_MASS;
      v[k] += f[k] * h;
      v[k + 1] += f[k + 1] * h;
      v[k + 2] += f[k + 2] * h;
      p[k] += v[k] * WALKER_DT;
      p[k + 1] += v[k + 1] * WALKER_DT;
      p[k + 2] += v[k + 2] * WALKER_DT;
    }
    body.feet.forEach((foot, i) => {
      this.touching[i] = p[foot * 3 + 1] < 0.01 ? 1 : 0;
    });
  }

  private spineMean(axis: number): number {
    let sum = 0;
    for (const s of this.body.spine) sum += this.position[s * 3 + axis];
    return sum / this.body.spine.length;
  }

  height(): number {
    return this.spineMean(1);
  }

  /** Avance hacia +x, en metros. */
  distance(): number {
    return this.spineMean(0);
  }

  drift(): number {
    return this.spineMean(2);
  }

  private pitch(): number {
    const { spine } = this.body;
    const first = spine[0] * 3;
    const last = spine[spine.length - 1] * 3;
    return this.position[last + 1] - this.position[first + 1];
  }

  /** Puntaje: avanzar derecho y sin arrastrar la panza :C */
  fitness(): number {
    const collapsed = this.height() < 0.45 ? 1 : 0;
    const score = this.distance() - 0.3 * Math.abs(this.drift()) - collapsed;
    return Number.isFinite(score) ? score : -100;
  }
}

/** Una criatura: cuerpo y cerebro. */
export class Walker extends WalkerBody {
  constructor(
    body: Anatomy,
    readonly brain: Network,
  ) {
    super(body);
  }

  step(world: WalkerWorld): void {
    if (this.tick % DECISION_TICKS === 0) this.command(this.brain.think(this.sense()));
    this.advance(world);
  }
}

/** Una población que aprende generación tras generación. */
export class WalkerSchool {
  generation = 0;
  best = 0;
  readonly history: number[] = [];
  walkers: Walker[] = [];
  private readonly body: Anatomy;
  private readonly rng: Rng;
  private tick = 0;

  constructor(
    pairs: number,
    public size: number,
    public mutation: number,
    public world: WalkerWorld,
    seed: number,
  ) {
    this.body = buildAnatomy(pairs);
    this.rng = createRng(seed);
    const shape = brainShape(this.body);
    this.hatch(Array.from({ length: size }, () => randomWeights(shape, this.rng)));
  }

  private hatch(genomes: Float32Array[]): void {
    const shape = brainShape(this.body);
    this.walkers = genomes.map((w) => new Walker(this.body, new Network(shape, w)));
    this.tick = 0;
  }

  get progress(): number {
    return (this.tick * WALKER_DT) / EPISODE_SECONDS;
  }

  /** Un paso para todos. Devuelve true si acaba de nacer otra generación :D */
  step(): boolean {
    for (const w of this.walkers) w.step(this.world);
    this.tick++;
    if (this.tick * WALKER_DT < EPISODE_SECONDS) return false;
    const scored = this.walkers.map((w) => ({ weights: w.brain.weights, fitness: w.fitness() }));
    this.best = Math.max(...scored.map((s) => s.fitness));
    this.history.push(this.best);
    this.generation++;
    this.hatch(nextGeneration(scored, this.size, this.mutation, this.rng));
    return true;
  }

  train(generations: number): void {
    const target = this.generation + generations;
    while (this.generation < target) this.step();
  }
}
