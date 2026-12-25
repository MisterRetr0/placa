/**
 * Modelo de Kuramoto: muchos ritmos que se contagian :D
 *
 *   dθᵢ/dt = ωᵢ + K·r·sin(ψ - θᵢ)
 *
 * Sirve para luciérnagas, metrónomos, marcapasos y, con cuidado, para pensar en
 * ritmos cerebrales. Con poco acoplamiento cada quien va por su lado; pasado un
 * valor crítico, de golpe se ponen de acuerdo :o
 *
 * Unidades: fases en rad, ritmos ωᵢ y acoplamiento K en rad/s.
 *
 * Aproximaciones: todos escuchan a todos por igual, sin distancia ni retraso, y el paso es de
 * Euler, de primer orden. Las luciérnagas reales solo ven a sus vecinas :C
 */
import type { Rng, Simulation } from '@placa/core';

const TAU = 2 * Math.PI;

export class Kuramoto implements Simulation {
  /** Fase de cada unidad, siempre entre 0 y 2π. */
  readonly phase: Float64Array;
  /** Ritmo propio, en rad/s. */
  readonly frequency: Float64Array;
  /**
   * Unidades que completaron una vuelta en el último paso, o sea, que parpadearon: valen las
   * primeras `firedCount` y el resto es -1. Se reescribe en cada paso.
   */
  readonly fired: Int32Array;
  firedCount = 0;
  /** Coherencia: 0 es desorden total, 1 es unísono. */
  order = 0;
  /** Fase media ψ, en rad, entre -π y π. */
  mean = 0;
  private orderSum = 0;
  private samples = 0;

  /**
   * @param spread Dispersión γ de los ritmos (distribución de Lorentz).
   *               El acoplamiento crítico es exactamente 2γ : )
   * @param center Ritmo común, en rad/s. Hace girar a todos juntos sin cambiar la sincronía.
   *               Con 0, la mitad gira al revés y no parpadea.
   */
  constructor(
    readonly count: number,
    public coupling: number,
    spread: number,
    rng: Rng,
    center = 0,
  ) {
    this.phase = Float64Array.from({ length: count }, () => rng() * TAU);
    // Cuantiles en vez de azar: menos ruido con pocas unidades.
    this.frequency = Float64Array.from(
      { length: count },
      (_, i) => center + spread * Math.tan(Math.PI * ((i + 0.5) / count - 0.5)),
    );
    this.fired = new Int32Array(count).fill(-1);
    this.updateOrder();
  }

  /** Recalcula `order` y `mean`. Solo hace falta llamarlo si mueves `phase` a mano. */
  updateOrder(): void {
    let x = 0;
    let y = 0;
    for (let i = 0; i < this.count; i++) {
      x += Math.cos(this.phase[i]);
      y += Math.sin(this.phase[i]);
    }
    this.order = Math.sqrt(x * x + y * y) / this.count;
    this.mean = Math.atan2(y, x);
  }

  step(dt: number): void {
    const { phase, frequency, fired, mean } = this;
    const pull = this.coupling * this.order;
    fired.fill(-1, 0, this.firedCount);
    this.firedCount = 0;
    for (let i = 0; i < this.count; i++) {
      const next = phase[i] + dt * (frequency[i] + pull * Math.sin(mean - phase[i]));
      if (next >= TAU) fired[this.firedCount++] = i;
      const wrapped = next - TAU * Math.floor(next / TAU);
      // Un negativo diminuto se redondea justo a 2π, que es lo mismo que 0.
      phase[i] = wrapped < TAU ? wrapped : 0;
    }
    // Se mide al final: así lo que se lee corresponde a las fases que se dibujan : )
    this.updateOrder();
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
