/**
 * Evolución repartida en lotes, para entrenar en Web Workers :D
 *
 * `Evolution` guarda la población y el azar; `evaluateBatch` hace el trabajo
 * pesado y es una función pura: mismos datos, mismo resultado. Los lotes pueden
 * volver en cualquier orden y la curva sale idéntica a la de entrenar en serie.
 *
 * Límite :C la igualdad es bit a bit dentro de un mismo motor de JavaScript.
 * `Math.sin` o `Math.tanh` pueden variar en el último bit entre navegadores, y
 * una criatura caótica amplifica esa diferencia.
 */
import { createRng, type Rng } from '@placa/core';
import type { Brain } from './brain.js';
import { DRIVER_EPISODE_SECONDS, Track } from './driver.js';
import { nextGeneration, randomWeights, weightCount } from './network.js';
import { createDriver, createWalker, taskShape, type NetworkTask } from './tasks.js';
import { buildAnatomy, EPISODE_SECONDS, WALKER_DT } from './walker.js';

/** Trabajo para un worker. Pasa por `postMessage` tal cual. */
export interface EvaluationJob {
  /** Identifica la ronda: una respuesta de otra ronda se descarta. */
  ticket: number;
  /** Posición del primer agente del lote dentro de la población. */
  first: number;
  task: NetworkTask;
  /** Pesos de todos los agentes, uno tras otro. Es una copia: se puede transferir. */
  genomes: Float32Array<ArrayBuffer>;
}

export interface EvaluationResult {
  ticket: number;
  first: number;
  /** Metros con descuentos al caminar, vueltas al manejar. */
  fitness: Float64Array<ArrayBuffer>;
}

/** Vive un episodio completo por agente. No guarda nada entre llamadas : ) */
export function evaluateBatch(job: EvaluationJob): EvaluationResult {
  const { task, genomes, ticket, first } = job;
  const size = weightCount(taskShape(task));
  const fitness = new Float64Array(genomes.length / size);
  const live = episode(task);
  for (let i = 0; i < fitness.length; i++) {
    fitness[i] = live(genomes.subarray(i * size, (i + 1) * size));
  }
  return { ticket, first, fitness };
}

function episode(task: NetworkTask): (weights: Float32Array) => number {
  if (task.kind === 'walk') {
    const body = buildAnatomy(task.pairs);
    return (weights) => {
      const walker = createWalker(task, weights, body);
      for (let t = 0; t * WALKER_DT < EPISODE_SECONDS; t++) walker.step(task.world);
      return walker.fitness();
    };
  }
  const track = new Track(task.trackSeed);
  return (weights) => {
    const car = createDriver(task, weights, track);
    while (car.alive && car.time < DRIVER_EPISODE_SECONDS) car.step(task.world);
    return car.laps;
  };
}

/** Población que evoluciona sin evaluarse a sí misma: otros le traen los puntajes. */
export class Evolution {
  generation = 0;
  /** Mejor puntaje de la última generación. */
  best = 0;
  /** El mejor de la última generación, listo para guardar. */
  champion: Brain | undefined;
  readonly history: number[] = [];
  genomes: Float32Array[];
  private readonly rng: Rng;
  private readonly genomeSize: number;
  private ticket = 0;
  private fitness: Float64Array;
  private pending: number;

  constructor(
    private current: NetworkTask,
    readonly size: number,
    public mutation: number,
    readonly seed: number,
  ) {
    if (!Number.isInteger(size) || size < 1) throw new Error('La población necesita alguien :C');
    this.rng = createRng(seed);
    const shape = taskShape(current);
    this.genomeSize = weightCount(shape);
    this.genomes = Array.from({ length: size }, () => randomWeights(shape, this.rng));
    this.fitness = new Float64Array(size).fill(NaN);
    this.pending = size;
  }

  get task(): NetworkTask {
    return this.current;
  }

  /** Cambia la gravedad, la pista o el agarre sin olvidar lo aprendido :o */
  changeTask(task: NetworkTask): void {
    if (task.kind !== this.current.kind || weightCount(taskShape(task)) !== this.genomeSize) {
      throw new Error('Ese cuerpo necesita otra red: empieza una evolución nueva :C');
    }
    this.current = task;
    this.openRound();
  }

  /** Reparte la generación actual en `parts` lotes o menos. */
  jobs(parts: number): EvaluationJob[] {
    const { size, genomeSize, ticket, current: task } = this;
    const count = Math.max(1, Math.min(size, Math.floor(parts)));
    return Array.from({ length: count }, (_, p) => {
      const first = Math.floor((p * size) / count);
      const last = Math.floor(((p + 1) * size) / count);
      const genomes = new Float32Array((last - first) * genomeSize);
      for (let i = first; i < last; i++) genomes.set(this.genomes[i], (i - first) * genomeSize);
      return { ticket, first, task, genomes };
    });
  }

  /**
   * Recibe un lote evaluado, en cualquier orden. Devuelve true si con él acaba de
   * nacer otra generación. Las respuestas atrasadas o repetidas no cuentan.
   */
  receive({ ticket, first, fitness }: EvaluationResult): boolean {
    if (ticket !== this.ticket) return false;
    if (!Number.isInteger(first) || first < 0 || first + fitness.length > this.size) {
      throw new Error('El lote no cabe en la población :C');
    }
    if (!fitness.every(Number.isFinite)) throw new Error('Un puntaje no es un número :C');
    fitness.forEach((value, i) => {
      if (Number.isNaN(this.fitness[first + i])) this.pending--;
      this.fitness[first + i] = value;
    });
    if (this.pending > 0) return false;

    const scored = this.genomes.map((weights, i) => ({ weights, fitness: this.fitness[i] }));
    const winner = scored.reduce((a, b) => (b.fitness > a.fitness ? b : a));
    this.best = winner.fitness;
    this.history.push(this.best);
    this.generation++;
    this.champion = {
      task: this.current,
      seed: this.seed,
      trained: this.generation,
      score: this.best,
      weights: winner.weights.slice(),
    };
    // El azar se gasta solo aquí, con la generación completa: por eso el orden no importa :D
    this.genomes = nextGeneration(scored, this.size, this.mutation, this.rng);
    this.openRound();
    return true;
  }

  private openRound(): void {
    this.ticket++;
    this.fitness.fill(NaN);
    this.pending = this.size;
  }
}
