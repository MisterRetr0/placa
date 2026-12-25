/**
 * Caminar, manejar y hablar como entornos `reset / step / reward` :D
 *
 * Usan los mismos cuerpos que la evolución, así que cualquier algoritmo compite
 * con las mismas reglas. La recompensa es lo que cambió el puntaje en el paso, y
 * por eso la suma del episodio da el puntaje que usa la evolución (al caminar,
 * menos el de la postura inicial).
 */
import {
  createRng,
  type ActionSpace,
  type Environment,
  type EnvironmentStep,
  type Rng,
} from '@placa/core';
import { DRIVER_EPISODE_SECONDS, DRIVER_SHAPE, DriverBody, Track } from './driver.js';
import type { DriveTask, TalkTask, WalkTask } from './tasks.js';
import {
  brainShape,
  buildAnatomy,
  DECISION_TICKS,
  EPISODE_SECONDS,
  WALKER_DT,
  WalkerBody,
  type Anatomy,
} from './walker.js';

/** Copia la acción recortada a [-1, 1]. Un NaN se dice de frente, no se arrastra :C */
function readContinuous(action: ArrayLike<number>, out: Float32Array): void {
  if (action.length !== out.length) {
    throw new Error(`La acción necesita ${out.length} números y llegaron ${action.length} :C`);
  }
  for (let i = 0; i < out.length; i++) {
    if (Number.isNaN(action[i])) throw new Error('La acción trae un NaN :C');
    out[i] = Math.max(-1, Math.min(1, action[i]));
  }
}

function assertPlaying(result: EnvironmentStep): void {
  if (result.terminated || result.truncated) {
    throw new Error('No hay episodio en marcha: llama a reset() : )');
  }
}

/** Antes del primer reset no hay episodio, igual que después del último paso. */
const idle = (size: number): EnvironmentStep => ({
  observation: new Float32Array(size),
  reward: 0,
  terminated: false,
  truncated: true,
});

/**
 * Caminar. Cada paso es una decisión y dura 1/60 s; el episodio, 480 pasos (8 s).
 *
 * Percibe: seno y coseno del ritmo interno, altura e inclinación del lomo
 * (escaladas) y, por pata, 1 si toca el suelo. Acción: un número por músculo, de
 * -1 (encoger 24 %) a 1 (estirar 24 %), que el músculo sigue con retraso.
 * Recompensa: metros ganados hacia +x, menos 0.3 por metro de desvío lateral y
 * menos 1 si la panza baja de 0.45 m.
 */
export class WalkEnvironment implements Environment {
  readonly observationSize: number;
  readonly action: ActionSpace;
  /** El cuerpo, para dibujarlo. Cambia en cada `reset`. */
  walker: WalkerBody;
  private readonly body: Anatomy;
  private readonly command: Float32Array;
  private readonly result: EnvironmentStep;
  private tick = 0;
  private score = 0;

  constructor(readonly task: WalkTask) {
    this.body = buildAnatomy(task.pairs);
    this.walker = new WalkerBody(this.body);
    const { inputs, outputs } = brainShape(this.body);
    this.observationSize = inputs;
    this.action = { kind: 'continuous', size: outputs };
    this.command = new Float32Array(outputs);
    this.result = idle(inputs);
  }

  /** Sin semilla: aquí no hay azar y siempre sale de la misma postura : ) */
  reset(): Float32Array {
    this.walker = new WalkerBody(this.body);
    this.tick = 0;
    this.score = this.walker.fitness();
    this.result.terminated = this.result.truncated = false;
    return (this.result.observation = this.walker.sense());
  }

  step(action: ArrayLike<number>): EnvironmentStep {
    const { result, walker } = this;
    assertPlaying(result);
    readContinuous(action, this.command);
    walker.command(this.command);
    for (let i = 0; i < DECISION_TICKS; i++) walker.advance(this.task.world);
    this.tick += DECISION_TICKS;
    const score = walker.fitness();
    result.reward = score - this.score;
    this.score = score;
    result.observation = walker.sense();
    result.terminated = !Number.isFinite(walker.height());
    result.truncated = !result.terminated && this.tick * WALKER_DT >= EPISODE_SECONDS;
    return result;
  }
}

/**
 * Manejar. Cada paso dura 1/60 s; el episodio, hasta 40 s.
 *
 * Percibe: siete rayos y su velocidad, todo de -1 a 1 (rayo: -1 pegado a la
 * orilla, 1 a 5 m o más; velocidad: 0 quieto, 1 al máximo). Acción: rueda
 * izquierda y derecha, de -1 (parada) a 1 (`topSpeed`). Recompensa: vueltas
 * ganadas, negativa si retrocede. Termina al salirse, al retroceder de la salida
 * o tras 1.5 s sin avanzar.
 */
export class DriveEnvironment implements Environment {
  readonly observationSize = DRIVER_SHAPE.inputs;
  readonly action: ActionSpace = { kind: 'continuous', size: DRIVER_SHAPE.outputs };
  /** El carro y la pista, para dibujarlos. El carro cambia en cada `reset`. */
  car: DriverBody;
  track: Track;
  private trackSeed: number;
  private readonly wheels = new Float32Array(DRIVER_SHAPE.outputs);
  private readonly result = idle(DRIVER_SHAPE.inputs);

  constructor(readonly task: DriveTask) {
    this.trackSeed = task.trackSeed;
    this.track = new Track(task.trackSeed);
    this.car = new DriverBody(this.track);
  }

  /** `seed` es la semilla de la pista: con otra semilla se maneja en otra pista :o */
  reset(seed: number): Float32Array {
    if (seed !== this.trackSeed) {
      this.track = new Track(seed);
      this.trackSeed = seed;
    }
    this.car = new DriverBody(this.track);
    this.result.terminated = this.result.truncated = false;
    return (this.result.observation = this.car.sense(this.task.world));
  }

  step(action: ArrayLike<number>): EnvironmentStep {
    const { result, car } = this;
    assertPlaying(result);
    readContinuous(action, this.wheels);
    const before = car.laps;
    car.drive(this.task.world, this.wheels[0], this.wheels[1]);
    result.reward = car.laps - before;
    result.terminated = !car.alive;
    result.truncated = car.alive && car.time >= DRIVER_EPISODE_SECONDS;
    result.observation = car.sense(this.task.world);
    return result;
  }
}

/**
 * Lenguaje: el juego de Lewis por turnos, para dos agentes.
 *
 * Una ronda son dos pasos. En `speak` se ve una idea y se elige un sonido; en
 * `listen` se ve el sonido oído y se elige una idea. La observación tiene
 * `meanings + symbols` casillas con un único 1: la idea va en las primeras y el
 * sonido en las últimas. Recompensa: 1 para los dos si aciertan, al terminar
 * `listen`; en `speak` siempre es 0.
 */
export class TalkEnvironment implements Environment {
  readonly observationSize: number;
  turn: 'speak' | 'listen' = 'speak';
  private readonly speaking: ActionSpace;
  private readonly listening: ActionSpace;
  private readonly result: EnvironmentStep;
  private rng: Rng = createRng(0);
  private meaning = 0;
  private round = 0;

  constructor(
    readonly task: TalkTask,
    /** Rondas por episodio. */
    readonly rounds = 50,
  ) {
    this.observationSize = task.meanings + task.symbols;
    this.speaking = { kind: 'discrete', options: task.symbols };
    this.listening = { kind: 'discrete', options: task.meanings };
    this.result = idle(this.observationSize);
  }

  get action(): ActionSpace {
    return this.turn === 'speak' ? this.speaking : this.listening;
  }

  reset(seed: number): Float32Array {
    this.rng = createRng(seed);
    this.round = 0;
    this.result.terminated = this.result.truncated = false;
    this.think();
    return this.result.observation;
  }

  private show(slot: number): void {
    this.result.observation.fill(0)[slot] = 1;
  }

  private think(): void {
    this.turn = 'speak';
    this.meaning = Math.floor(this.rng() * this.task.meanings);
    this.show(this.meaning);
  }

  step(action: ArrayLike<number>): EnvironmentStep {
    const { result, rng, task } = this;
    assertPlaying(result);
    const choice = action[0];
    const options = this.turn === 'speak' ? task.symbols : task.meanings;
    if (!Number.isInteger(choice) || choice < 0 || choice >= options) {
      throw new Error(`La acción debe ser un entero de 0 a ${options - 1} :C`);
    }
    if (this.turn === 'speak') {
      const heard = rng() < task.noise ? Math.floor(rng() * task.symbols) : choice;
      this.turn = 'listen';
      this.show(task.meanings + heard);
      result.reward = 0;
      return result;
    }
    result.reward = choice === this.meaning ? 1 : 0;
    result.truncated = ++this.round >= this.rounds;
    this.think();
    return result;
  }
}
