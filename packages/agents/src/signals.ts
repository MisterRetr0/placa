/**
 * Dos agentes que inventan un lenguaje :D
 *
 * Juego de Lewis: el emisor ve un objeto y elige un sonido; el receptor oye el
 * sonido y elige un objeto. Si coinciden, los dos ganan. Nadie les da un
 * diccionario: lo acuerdan jugando :o
 *
 * Aprenden con REINFORCE: lo que funcionó se vuelve más probable.
 */
import type { Rng } from '@placa/core';

export interface Round {
  meaning: number;
  /** Sonido emitido y sonido oído: con ruido pueden no coincidir :C */
  sent: number;
  heard: number;
  guess: number;
  success: boolean;
}

function softmax(row: Float32Array, out: Float32Array): void {
  let max = -Infinity;
  for (const v of row) max = Math.max(max, v);
  let sum = 0;
  for (let i = 0; i < row.length; i++) sum += out[i] = Math.exp(row[i] - max);
  for (let i = 0; i < row.length; i++) out[i] /= sum;
}

function pick(p: Float32Array, rng: Rng): number {
  let r = rng();
  for (let i = 0; i < p.length; i++) {
    r -= p[i];
    if (r <= 0) return i;
  }
  return p.length - 1;
}

export class SignalGame {
  rounds = 0;
  /** Acierto reciente (media móvil exponencial). */
  accuracy: number;
  readonly history: number[] = [];
  private readonly speaker: Float32Array[];
  private readonly listener: Float32Array[];
  private readonly speakP: Float32Array;
  private readonly hearP: Float32Array;

  constructor(
    readonly meanings: number,
    readonly symbols: number,
    private readonly rng: Rng,
  ) {
    const table = (rows: number, cols: number) =>
      Array.from({ length: rows }, () => Float32Array.from({ length: cols }, () => rng() * 0.1));
    this.speaker = table(meanings, symbols);
    this.listener = table(symbols, meanings);
    this.speakP = new Float32Array(symbols);
    this.hearP = new Float32Array(meanings);
    this.accuracy = 1 / meanings;
  }

  play(rate: number, noise: number): Round {
    const { rng } = this;
    const meaning = Math.floor(rng() * this.meanings);
    softmax(this.speaker[meaning], this.speakP);
    const sent = pick(this.speakP, rng);
    const heard = rng() < noise ? Math.floor(rng() * this.symbols) : sent;
    softmax(this.listener[heard], this.hearP);
    const guess = pick(this.hearP, rng);
    const success = guess === meaning;

    // Ventaja: ¿fue mejor de lo que esperábamos? : )
    const advantage = (success ? 1 : 0) - this.accuracy;
    const learn = (row: Float32Array, p: Float32Array, chosen: number) => {
      for (let i = 0; i < row.length; i++) {
        row[i] += rate * advantage * ((i === chosen ? 1 : 0) - p[i]);
      }
    };
    learn(this.speaker[meaning], this.speakP, sent);
    learn(this.listener[heard], this.hearP, guess);

    this.accuracy += ((success ? 1 : 0) - this.accuracy) * 0.01;
    this.rounds++;
    if (this.rounds % 50 === 0) this.history.push(this.accuracy);
    return { meaning, sent, heard, guess, success };
  }

  /** Probabilidad de que `meaning` se diga con `symbol`. */
  probability(meaning: number, symbol: number): number {
    softmax(this.speaker[meaning], this.speakP);
    return this.speakP[symbol];
  }

  /** Copia de lo aprendido: la tabla de quien habla y luego la de quien escucha. */
  exportWeights(): Float32Array {
    return Float32Array.from([...this.speaker, ...this.listener].flatMap((row) => [...row]));
  }

  /** Recupera un lenguaje guardado con las mismas ideas y sonidos. */
  importWeights(weights: Float32Array): void {
    if (weights.length !== 2 * this.meanings * this.symbols) {
      throw new Error('Ese lenguaje tiene otras ideas u otros sonidos :C');
    }
    let k = 0;
    for (const row of [...this.speaker, ...this.listener]) {
      row.set(weights.subarray(k, (k += row.length)));
    }
  }

  /** Techo teórico: con menos sonidos que ideas, alguna queda sin nombre :C */
  ceiling(noise: number): number {
    const share = Math.min(1, this.symbols / this.meanings);
    return share * (1 - noise + noise / this.symbols);
  }
}
