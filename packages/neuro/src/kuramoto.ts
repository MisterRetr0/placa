/**
 * Modelo de Kuramoto: muchos ritmos que se contagian :D
 *
 *   dθᵢ/dt = ωᵢ + K·r·sin(ψ - θᵢ)
 *
 * Sirve para luciérnagas, metrónomos, marcapasos y, con cuidado, para pensar en
 * ritmos cerebrales. Con poco acoplamiento cada quien va por su lado; pasado un
 * valor crítico, de golpe se ponen de acuerdo :o
 */
import type { Rng, Simulation } from '@placa/core';

export class Kuramoto implements Simulation {
  readonly phase: Float64Array;
  readonly frequency: Float64Array;
  /** Coherencia: 0 es desorden total, 1 es unísono. */
  order = 0;
  /** Fase media. */
  mean = 0;
  private orderSum = 0;
  private samples = 0;

  /**
   * @param spread Dispersión γ de los ritmos (distribución de Lorentz).
   *               El acoplamiento crítico es exactamente 2γ : )
   */
  constructor(
    readonly count: number,
    public coupling: number,
    spread: number,
    rng: Rng,
  ) {
    this.phase = Float64Array.from({ length: count }, () => rng() * 2 * Math.PI);
    // Cuantiles en vez de azar: menos ruido con pocas unidades.
    this.frequency = Float64Array.from(
      { length: count },
      (_, i) => spread * Math.tan(Math.PI * ((i + 0.5) / count - 0.5)),
    );
    this.updateOrder();
  }

  private updateOrder(): void {
    let x = 0;
    let y = 0;
    for (const p of this.phase) {
      x += Math.cos(p);
      y += Math.sin(p);
    }
    this.order = Math.hypot(x, y) / this.count;
    this.mean = Math.atan2(y, x);
  }

  step(dt: number): void {
    this.updateOrder();
    const pull = this.coupling * this.order;
    for (let i = 0; i < this.count; i++) {
      this.phase[i] += dt * (this.frequency[i] + pull * Math.sin(this.mean - this.phase[i]));
    }
    this.orderSum += this.order;
    this.samples++;
  }

  /** Olvida el arranque para medir solo el régimen estable. */
  settle(): void {
    this.orderSum = 0;
    this.samples = 0;
  }

  measure(): { order: number } {
    return { order: this.samples ? this.orderSum / this.samples : this.order };
  }
}
