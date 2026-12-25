/**
 * Neuronas de integración y disparo con fuga (LIF) :D
 *
 *   τ dV/dt = -(V - Vreposo) + R·I
 *
 * La neurona se llena como un balde con un agujero. Si llega al umbral, dispara
 * y se vacía. Es la misma idea que el umbral de los péndulos: cruzar una línea
 * convierte algo continuo en un evento :o
 *
 * Aproximaciones: los disparos caen en pasos enteros (cada periodo se alarga hasta dos pasos),
 * tardan un paso en llegar y cada golpe salta de inmediato. Lo que llega durante el descanso se
 * pierde. La fuga entre eventos sí es exacta :C
 */
import type { Simulation } from '@placa/core';

export interface LifSettings {
  /** Constante de tiempo de la membrana (s). */
  tau: number;
  /** Voltajes en milivoltios. */
  rest: number;
  threshold: number;
  reset: number;
  /** Descanso obligatorio después de disparar (s). */
  refractory: number;
}

/** Valores de libro de texto para una neurona cortical genérica. */
export const LIF_DEFAULTS: LifSettings = {
  tau: 0.02,
  rest: -65,
  threshold: -50,
  reset: -65,
  refractory: 0.002,
};

/** Frecuencia de disparo exacta con entrada constante `drive` = R·I en mV. */
export function lifRate(drive: number, s: LifSettings = LIF_DEFAULTS): number {
  const gap = s.threshold - s.rest;
  if (drive <= gap) return 0; // nunca llega al umbral :C
  const start = s.reset - s.rest;
  return 1 / (s.refractory + s.tau * Math.log((drive - start) / (drive - gap)));
}

export class LifNetwork implements Simulation {
  readonly voltage: Float64Array;
  /** Entrada externa por neurona (mV). */
  readonly drive: Float64Array;
  /** weights[destino * n + origen]: salto de voltaje por disparo (mV). */
  readonly weights: Float32Array;
  /**
   * Neuronas que dispararon en el último paso: valen las primeras `firedCount` y el resto es -1.
   * Se reescribe en cada paso; si un cuadro da varios, léelo después de cada uno :o
   */
  readonly fired: Int32Array;
  firedCount = 0;
  /** Hora del último disparo de cada neurona (s); -Infinity si nunca disparó. */
  readonly lastSpike: Float64Array;
  spikes = 0;
  /** Segundos simulados. */
  time = 0;
  /** Descanso que le queda a cada neurona (s). */
  private readonly rest: Float64Array;
  /** Golpes de fuera que esperan el próximo paso (mV). */
  private readonly pending: Float64Array;
  /** Los disparos del paso anterior, que apenas van llegando. */
  private readonly arriving: Int32Array;

  constructor(
    readonly count: number,
    readonly settings: LifSettings = LIF_DEFAULTS,
  ) {
    this.voltage = new Float64Array(count).fill(settings.rest);
    this.drive = new Float64Array(count);
    this.weights = new Float32Array(count * count);
    this.rest = new Float64Array(count);
    this.pending = new Float64Array(count);
    this.fired = new Int32Array(count).fill(-1);
    this.arriving = new Int32Array(count);
    this.lastSpike = new Float64Array(count).fill(-Infinity);
  }

  /** Golpe de fuera: sube el voltaje `jump` mV en el próximo paso. Varios se suman. */
  inject(neuron: number, jump: number): void {
    this.pending[neuron] += jump;
  }

  step(dt: number): void {
    const { voltage: v, drive, weights, pending, fired, arriving, count: n, settings: s } = this;
    const leak = Math.exp(-dt / s.tau);
    const arrivals = this.firedCount;
    for (let k = 0; k < arrivals; k++) {
      arriving[k] = fired[k];
      fired[k] = -1;
    }
    this.firedCount = 0;
    this.time += dt;
    for (let i = 0; i < n; i++) {
      if (this.rest[i] > 1e-12) {
        this.rest[i] -= dt;
        continue;
      }
      // Solución exacta entre eventos: el paso no mete error en la fuga : )
      const goal = s.rest + drive[i];
      v[i] = goal + (v[i] - goal) * leak;
      v[i] += pending[i];
      for (let k = 0; k < arrivals; k++) v[i] += weights[i * n + arriving[k]];
      if (v[i] >= s.threshold) {
        v[i] = s.reset;
        this.rest[i] = s.refractory;
        this.lastSpike[i] = this.time;
        fired[this.firedCount++] = i;
      }
    }
    pending.fill(0);
    this.spikes += this.firedCount;
  }

  measure(): { rate: number } {
    return { rate: this.time > 0 ? this.spikes / this.count / this.time : 0 };
  }
}
