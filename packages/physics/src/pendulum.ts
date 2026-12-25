/**
 * Grupo de péndulos no lineales :D
 *
 * Ecuación:  θ'' = -(g / L)·sin θ - c·θ'
 * Usamos sin θ completo (no la aproximación de ángulo pequeño), así que las
 * amplitudes grandes oscilan más lento, como en la vida real : )
 *
 * Las longitudes se calculan para la Tierra. Con ángulo grande todos se alargan en el mismo
 * factor, así que siguen reencontrándose: solo el ciclo dura más.
 *
 * Aproximaciones: masas puntuales en varillas sin peso y sin choques entre ellas. Cambiar
 * `gravity` en marcha conserva la amplitud de cada péndulo (escala su velocidad), que no es
 * lo que haría un cambio brusco de planeta :C
 * Unidades: metros, segundos y radianes.
 */
import type { Simulation } from '@placa/core';

export const EARTH_GRAVITY = 9.81;

/** Media aritmético-geométrica de 1 y `b`: con ella el periodo grande es exacto : ) */
export function agm(b: number): number {
  let a = 1;
  for (let i = 0; i < 12 && a - b > 1e-12; i++) {
    const mean = (a + b) / 2;
    b = Math.sqrt(a * b);
    a = mean;
  }
  return a;
}

export class PendulumArray implements Simulation {
  /** Longitudes en m: la primera es la más larga. */
  readonly length: Float64Array;
  /** Ángulos desde la vertical, en rad. */
  readonly angle: Float64Array;
  /** Velocidades angulares, en rad/s. */
  readonly velocity: Float64Array;
  /** Fricción viscosa c, en 1/s. */
  damping = 0;
  /** Ángulo que se vigila, en rad. */
  threshold = 0;
  /** Cuántos cruces del umbral van desde que se soltaron. */
  crossings = 0;
  /** Ciclos completados desde que se soltaron, con decimales. */
  phase = 0;
  /**
   * Un péndulo cruzó el umbral: aquí nace una nota :o
   * La rapidez angular (rad/s) decide qué tan fuerte suena.
   */
  onCross: (index: number, speed: number) => void = () => {};
  private pull = EARTH_GRAVITY;

  /**
   * @param count   Cuántos péndulos.
   * @param cycle   Segundos (en la Tierra y con ángulo pequeño) hasta que todos coinciden.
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

  /** Gravedad en m/s², mayor que cero. */
  get gravity(): number {
    return this.pull;
  }
  set gravity(value: number) {
    if (!(value > 0)) throw new RangeError(`La gravedad debe ser positiva, no ${value}`);
    // Mismo recorrido, contado más rápido o más lento: la amplitud no cambia : )
    const scale = Math.sqrt(value / this.pull);
    for (let i = 0; i < this.count; i++) this.velocity[i] *= scale;
    this.pull = value;
  }

  /** Suelta todos desde el mismo ángulo (rad), en reposo, y vuelve a contar. */
  release(angle: number): void {
    this.angle.fill(angle);
    this.velocity.fill(0);
    this.crossings = 0;
    this.phase = 0;
  }

  /**
   * Segundos que dura ahora un ciclo, según la gravedad y la amplitud del péndulo más largo:
   * T = T₀ / AGM(1, cos(A/2)).
   */
  cycleSeconds(): number {
    const swing = (this.length[0] * this.velocity[0] ** 2) / (2 * this.pull);
    const cosine = Math.max(-0.99, Math.cos(this.angle[0]) - swing);
    const stretch = 1 / agm(Math.sqrt((1 + cosine) / 2));
    return this.cycle * Math.sqrt(EARTH_GRAVITY / this.pull) * stretch;
  }

  /** Un paso RK4 de `dt` segundos. */
  step(dt: number): void {
    const { angle, velocity, damping: c, threshold } = this;
    this.phase += dt / this.cycleSeconds();
    for (let i = 0; i < this.count; i++) {
      const w2 = this.pull / this.length[i];
      const q = angle[i];
      const p = velocity[i];

      const k1p = -w2 * Math.sin(q) - c * p;
      const k2q = p + 0.5 * dt * k1p;
      const k2p = -w2 * Math.sin(q + 0.5 * dt * p) - c * k2q;
      const k3q = p + 0.5 * dt * k2p;
      const k3p = -w2 * Math.sin(q + 0.5 * dt * k2q) - c * k3q;
      const k4q = p + dt * k3p;
      const k4p = -w2 * Math.sin(q + dt * k3q) - c * k4q;

      const next = q + (dt / 6) * (p + 2 * k2q + 2 * k3q + k4q);
      angle[i] = next;
      velocity[i] = p + (dt / 6) * (k1p + 2 * k2p + 2 * k3p + k4p);

      if ((q - threshold) * (next - threshold) < 0) {
        this.crossings += 1;
        this.onCross(i, Math.abs(velocity[i]));
      }
    }
  }

  /** `energy` en J/kg, `crossings` y `cycle`, el avance del ciclo actual de 0 a 1. */
  measure(): Record<string, number> {
    return { energy: this.energy(), crossings: this.crossings, cycle: this.phase % 1 };
  }

  /** Energía por unidad de masa (J/kg). Sin fricción debe quedarse quieta : ) */
  energy(): number {
    let total = 0;
    for (let i = 0; i < this.count; i++) {
      const L = this.length[i];
      total += 0.5 * (L * this.velocity[i]) ** 2 + this.pull * L * (1 - Math.cos(this.angle[i]));
    }
    return total;
  }
}
