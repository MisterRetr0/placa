/**
 * Grupo de péndulos no lineales :D
 *
 * Ecuación:  θ'' = -(g / L)·sin θ - c·θ'
 * Usamos sin θ completo (no la aproximación de ángulo pequeño), así que las
 * amplitudes grandes oscilan más lento, como en la vida real : )
 */
export const EARTH_GRAVITY = 9.81;

/** Un péndulo cruzó el umbral: aquí nace una nota :o */
export interface Crossing {
  index: number;
  /** Rapidez angular al cruzar (rad/s): decide qué tan fuerte suena. */
  speed: number;
}

export class PendulumArray {
  readonly length: Float64Array;
  readonly angle: Float64Array;
  readonly velocity: Float64Array;

  /**
   * @param count   Cuántos péndulos.
   * @param cycle   Segundos (en la Tierra) hasta que todos vuelven a coincidir.
   * @param slowest Oscilaciones que da el más lento en un ciclo.
   */
  constructor(
    readonly count: number,
    readonly cycle = 40,
    slowest = 24,
  ) {
    this.length = new Float64Array(count);
    this.angle = new Float64Array(count);
    this.velocity = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      // Cada péndulo da exactamente una oscilación más que su vecino:
      // de ahí salen las serpientes y las espirales :D
      const period = cycle / (slowest + i);
      this.length[i] = EARTH_GRAVITY * (period / (2 * Math.PI)) ** 2;
    }
  }

  /** Suelta todos desde el mismo ángulo (radianes), en reposo. */
  release(angle: number): void {
    this.angle.fill(angle);
    this.velocity.fill(0);
  }

  /** Un paso RK4. Devuelve los cruces del ángulo `threshold`. */
  step(dt: number, gravity: number, damping: number, threshold: number): Crossing[] {
    const crossings: Crossing[] = [];
    for (let i = 0; i < this.count; i++) {
      const w2 = gravity / this.length[i];
      const q = this.angle[i];
      const p = this.velocity[i];
      const accel = (a: number, v: number) => -w2 * Math.sin(a) - damping * v;

      const k1q = p;
      const k1p = accel(q, p);
      const k2q = p + 0.5 * dt * k1p;
      const k2p = accel(q + 0.5 * dt * k1q, k2q);
      const k3q = p + 0.5 * dt * k2p;
      const k3p = accel(q + 0.5 * dt * k2q, k3q);
      const k4q = p + dt * k3p;
      const k4p = accel(q + dt * k3q, k4q);

      const next = q + (dt / 6) * (k1q + 2 * k2q + 2 * k3q + k4q);
      this.angle[i] = next;
      this.velocity[i] = p + (dt / 6) * (k1p + 2 * k2p + 2 * k3p + k4p);

      if ((q - threshold) * (next - threshold) < 0) {
        crossings.push({ index: i, speed: Math.abs(this.velocity[i]) });
      }
    }
    return crossings;
  }

  /** Energía por unidad de masa (J/kg). Sin fricción debe quedarse quieta : ) */
  energy(gravity: number): number {
    let total = 0;
    for (let i = 0; i < this.count; i++) {
      const L = this.length[i];
      total += 0.5 * (L * this.velocity[i]) ** 2 + gravity * L * (1 - Math.cos(this.angle[i]));
    }
    return total;
  }
}
