/**
 * Una red neuronal pequeñita :D
 *
 * Entradas -> capa oculta (tanh) -> salidas (tanh). Sin librerías, para que se
 * pueda leer completa de una sentada : )
 */
import { gaussian, type Rng } from '@placa/core';

export interface Shape {
  inputs: number;
  hidden: number;
  outputs: number;
}

export const weightCount = ({ inputs, hidden, outputs }: Shape): number =>
  (inputs + 1) * hidden + (hidden + 1) * outputs;

export class Network {
  private readonly hiddenValues: Float32Array;
  readonly output: Float32Array;

  constructor(
    readonly shape: Shape,
    public weights: Float32Array,
  ) {
    if (weights.length !== weightCount(shape)) {
      throw new Error('La red y sus pesos no encajan :C');
    }
    this.hiddenValues = new Float32Array(shape.hidden);
    this.output = new Float32Array(shape.outputs);
  }

  /** Piensa una vez. El resultado se reutiliza: cópialo si lo quieres guardar. */
  think(input: ArrayLike<number>): Float32Array {
    const { inputs, hidden, outputs } = this.shape;
    const w = this.weights;
    let k = 0;
    for (let h = 0; h < hidden; h++) {
      let sum = w[k++];
      for (let i = 0; i < inputs; i++) sum += w[k++] * input[i];
      this.hiddenValues[h] = Math.tanh(sum);
    }
    for (let o = 0; o < outputs; o++) {
      let sum = w[k++];
      for (let h = 0; h < hidden; h++) sum += w[k++] * this.hiddenValues[h];
      this.output[o] = Math.tanh(sum);
    }
    return this.output;
  }
}

export function randomWeights(shape: Shape, rng: Rng, spread = 0.8): Float32Array {
  return Float32Array.from({ length: weightCount(shape) }, () => gaussian(rng) * spread);
}

/**
 * Neuroevolución: sobreviven los mejores y sus hijos salen con pequeños errores.
 * Nadie les dice cómo hacerlo, solo qué tan bien les fue :o
 *
 * @param scored   Pesos y puntaje de la generación actual.
 * @param mutation Tamaño de los cambios al azar.
 */
export function nextGeneration(
  scored: readonly { weights: Float32Array; fitness: number }[],
  size: number,
  mutation: number,
  rng: Rng,
): Float32Array[] {
  const ranked = [...scored].sort((a, b) => b.fitness - a.fitness);
  const parents = ranked.slice(0, Math.max(2, Math.ceil(ranked.length * 0.25)));
  const eliteCount = Math.min(2, size);
  // Los dos mejores pasan intactos: así nunca se olvida lo aprendido : )
  const next = parents.slice(0, eliteCount).map((p) => p.weights.slice());
  while (next.length < size) {
    const a = parents[Math.floor(rng() * parents.length)].weights;
    const b = parents[Math.floor(rng() * parents.length)].weights;
    const mix = rng() < 0.3;
    next.push(
      a.map((w, i) => {
        const gene = mix && rng() < 0.5 ? b[i] : w;
        return rng() < 0.35 ? gene + gaussian(rng) * mutation : gene;
      }),
    );
  }
  return next;
}
