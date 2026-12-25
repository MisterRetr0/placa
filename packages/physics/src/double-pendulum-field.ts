/**
 * Un cuadro lleno de péndulos dobles, uno por píxel :D
 *
 * El lugar de cada uno son sus dos ángulos iniciales: a lo ancho el de la varilla de arriba y
 * a lo alto el de la de abajo. Todos se sueltan a la vez, en reposo y sin fricción. Las
 * ecuaciones son las de `DoublePendulum`; aquí van en un solo bucle y sin crear memoria.
 *
 * Aproximaciones: Runge-Kutta 4 de paso fijo, así que la energía deriva un poco (se mide en
 * `energyDrift`), y los ángulos se guardan entre −π y π, sin contar vueltas. En el caos, dos
 * cálculos correctos se separan igual que dos péndulos: pasados unos segundos solo se puede
 * comparar cómo se reparten, no píxel por píxel :C
 */
import type { Simulation } from '@placa/core';

const TAU = 2 * Math.PI;
/** Números por péndulo: los dos ángulos (rad) y sus dos velocidades (rad/s). */
const STATE = 4;

/** Qué parte del mapa de ángulos se mira. */
export interface AngleWindow {
  /** Centro, en radianes desde la vertical de abajo. */
  readonly a: number;
  readonly b: number;
  /** Lado del cuadro, en radianes. El mapa entero mide 2π. */
  readonly span: number;
}

export const WHOLE_MAP: AngleWindow = { a: 0, b: 0, span: TAU };

/**
 * Seno y coseno de lo que gira una varilla en una etapa, por su serie hasta x⁹ y x¹⁰. La más
 * rápida ronda 20 rad/s: a 1/120 s gira 0.2 rad y el error no pasa de 1e-15.
 */
function smallSine(x: number): number {
  const z = x * x;
  return x * (1 + z * (-1 / 6 + z * (1 / 120 + z * (-1 / 5040 + z / 362880))));
}
function smallCosine(x: number): number {
  const z = x * x;
  return 1 + z * (-1 / 2 + z * (1 / 24 + z * (-1 / 720 + z * (1 / 40320 - z / 3628800))));
}

/** El mismo ángulo, entre −π y π. */
export const wrapAngle = (angle: number): number => angle - TAU * Math.floor(angle / TAU + 0.5);

export class DoublePendulumField implements Simulation {
  /** `a, b, wa, wb` de cada péndulo, fila a fila; la primera fila es la de `b` menor. */
  readonly state: Float64Array;
  /** Segundos simulados desde que se soltaron. */
  time = 0;
  private window: AngleWindow = WHOLE_MAP;

  constructor(
    /** Péndulos por lado. */
    readonly side: number,
    window: AngleWindow = WHOLE_MAP,
    /** m/s² */
    readonly gravity = 9.81,
    /** Largo de cada varilla, en metros. */
    readonly rod = 0.5,
  ) {
    if (!(Number.isInteger(side) && side > 0))
      throw new RangeError('El lado es un entero mayor que 0');
    this.state = new Float64Array(side * side * STATE);
    this.release(window);
  }

  get count(): number {
    return this.side * this.side;
  }

  /** Vuelve a soltarlos todos, en reposo, desde los ángulos de `window`. */
  release(window: AngleWindow = this.window): void {
    this.window = window;
    this.time = 0;
    const { side, state } = this;
    for (let y = 0, k = 0; y < side; y++) {
      const b = wrapAngle(window.b + ((y + 0.5) / side - 0.5) * window.span);
      for (let x = 0; x < side; x++, k += STATE) {
        state[k] = wrapAngle(window.a + ((x + 0.5) / side - 0.5) * window.span);
        state[k + 1] = b;
        state[k + 2] = state[k + 3] = 0;
      }
    }
  }

  /** Un paso de Runge-Kutta 4 para todos. */
  step(dt: number): void {
    const { state, gravity: g, rod: L } = this;
    const half = dt / 2;
    const sixth = dt / 6;
    for (let k = 0; k < state.length; k += STATE) {
      const a0 = state[k];
      const b0 = state[k + 1];
      const wa0 = state[k + 2];
      const wb0 = state[k + 3];
      const sa0 = Math.sin(a0);
      const ca0 = Math.cos(a0);
      const sb0 = Math.sin(b0);
      const cb0 = Math.cos(b0);
      let sa = sa0;
      let ca = ca0;
      let sb = sb0;
      let cb = cb0;
      let wa = wa0;
      let wb = wb0;
      let sumA = 0;
      let sumB = 0;
      let sumWa = 0;
      let sumWb = 0;
      for (let stage = 0; stage < 4; stage++) {
        const sd = sa * cb - ca * sb;
        const cd = ca * cb + sa * sb;
        const den = L * (4 - 2 * cd * cd); // 3 − cos 2d
        const waa = wa * wa;
        const wbb = wb * wb;
        const accA = (-g * (3 * sa + sd * cb - cd * sb) - 2 * sd * L * (wbb + waa * cd)) / den;
        const accB = (2 * sd * (2 * waa * L + 2 * g * ca + wbb * L * cd)) / den;
        const weight = stage === 0 || stage === 3 ? 1 : 2;
        sumA += weight * wa;
        sumB += weight * wb;
        sumWa += weight * accA;
        sumWb += weight * accB;
        if (stage === 3) break;
        const h = stage === 2 ? dt : half;
        // El ángulo apenas avanza en una etapa: girar el seno y el coseno del principio sale
        // dos veces y media más barato que pedirlos otra vez : )
        let sine = smallSine(h * wa);
        let cosine = smallCosine(h * wa);
        sa = sa0 * cosine + ca0 * sine;
        ca = ca0 * cosine - sa0 * sine;
        sine = smallSine(h * wb);
        cosine = smallCosine(h * wb);
        sb = sb0 * cosine + cb0 * sine;
        cb = cb0 * cosine - sb0 * sine;
        wa = wa0 + h * accA;
        wb = wb0 + h * accB;
      }
      state[k] = wrapAngle(a0 + sixth * sumA);
      state[k + 1] = wrapAngle(b0 + sixth * sumB);
      state[k + 2] = wa0 + sixth * sumWa;
      state[k + 3] = wb0 + sixth * sumWb;
    }
    this.time += dt;
  }

  /** Energía por unidad de masa de uno, en J/kg. Igual que `DoublePendulum.energy`. */
  energy(index: number): number {
    return fieldEnergy(this.state, index, this.gravity, this.rod);
  }

  /** Cuánto se fue la energía de su valor inicial, en J/kg: la media y la peor. */
  energyDrift(): { mean: number; worst: number } {
    return fieldDrift(this.state, this.side, this.window, this.gravity, this.rod);
  }

  measure(): Record<string, number> {
    const { mean, worst } = this.energyDrift();
    return { time: this.time, energyDrift: mean, worstEnergyDrift: worst };
  }
}

/** Energía por unidad de masa del péndulo `index` de un campo, en J/kg. */
export function fieldEnergy(
  state: ArrayLike<number>,
  index: number,
  gravity: number,
  rod: number,
): number {
  const k = index * STATE;
  const a = state[k];
  const b = state[k + 1];
  const wa = state[k + 2];
  const wb = state[k + 3];
  const kinetic = rod * rod * (wa * wa + 0.5 * wb * wb + wa * wb * Math.cos(a - b));
  return kinetic + gravity * rod * (2 * (1 - Math.cos(a)) + (1 - Math.cos(b)));
}

/** Deriva de la energía de un campo cualquiera: sirve igual para el que calculó la gráfica. */
export function fieldDrift(
  state: ArrayLike<number>,
  side: number,
  window: AngleWindow = WHOLE_MAP,
  gravity = 9.81,
  rod = 0.5,
): { mean: number; worst: number } {
  let sum = 0;
  let worst = 0;
  for (let y = 0, i = 0; y < side; y++) {
    const b = window.b + ((y + 0.5) / side - 0.5) * window.span;
    for (let x = 0; x < side; x++, i++) {
      const a = window.a + ((x + 0.5) / side - 0.5) * window.span;
      const before = gravity * rod * (2 * (1 - Math.cos(a)) + (1 - Math.cos(b)));
      const gap = Math.abs(fieldEnergy(state, i, gravity, rod) - before);
      sum += gap;
      worst = Math.max(worst, gap);
    }
  }
  return { mean: sum / (side * side), worst };
}
