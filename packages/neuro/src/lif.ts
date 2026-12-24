/**
 * Neuronas de integración y disparo con fuga (LIF) :D
 *
 *   τ dV/dt = -(V - Vreposo) + R·I
 *
 * La neurona se llena como un balde con un agujero. Si llega al umbral, dispara
 * y se vacía. Es la misma idea que el umbral de los péndulos: cruzar una línea
 * convierte algo continuo en un evento :o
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
  /** Neuronas que dispararon en el último paso. */
  fired: number[] = [];
  spikes = 0;
  time = 0;
  private readonly rest: Float64Array;

  constructor(
    readonly count: number,
    readonly settings: LifSettings = LIF_DEFAULTS,
  ) {
    this.voltage = new Float64Array(count).fill(settings.rest);
    this.drive = new Float64Array(count);
    this.weights = new Float32Array(count * count);
    this.rest = new Float64Array(count);
  }

  step(dt: number): void {
    const { voltage: v, drive, weights, count: n, settings: s } = this;
    const leak = Math.exp(-dt / s.tau);
    const before = this.fired;
    this.fired = [];
    for (let i = 0; i < n; i++) {
      if (this.rest[i] > 1e-12) {
        this.rest[i] -= dt;
        continue;
      }
      // Solución exacta entre eventos: el paso no mete error en la fuga : )
      const goal = s.rest + drive[i];
      v[i] = goal + (v[i] - goal) * leak;
      for (const from of before) v[i] += weights[i * n + from];
      if (v[i] >= s.threshold) {
        v[i] = s.reset;
        this.rest[i] = s.refractory;
        this.fired.push(i);
      }
    }
    this.spikes += this.fired.length;
    this.time += dt;
  }

  measure(): { rate: number } {
    return { rate: this.time > 0 ? this.spikes / this.count / this.time : 0 };
  }
}
