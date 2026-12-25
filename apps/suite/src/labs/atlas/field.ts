/** Lo que la escena le pide al mapa, lo calcule la gráfica o el procesador : ) */
import type { AngleWindow } from '@placa/physics';
import type { Texture } from 'three';
import type { FieldPlan } from './rules.js';

export interface Atlas {
  readonly backend: 'webgpu' | 'cpu';
  readonly plan: FieldPlan;
  /**
   * Rojo: la luz de cada péndulo, de 0 a 1. Verde: su relieve, con 0.5 en lo plano. La primera
   * fila es la de `b` menor. Puede cambiar de objeto después de `resize`.
   */
  readonly texture: Texture;
  /** Los suelta a todos otra vez en `window`. La luz se queda como estaba y va a la nueva. */
  release(window: AngleWindow): void;
  /** Pide pasos; se hacen en el próximo `draw`. */
  step(steps: number): void;
  /** Otra cantidad de péndulos en la misma ventana, recién soltados. */
  resize(plan: FieldPlan): void;
  /**
   * Hace los pasos pedidos y pinta. `follow` es cuánto se acerca la luz a los péndulos en este
   * cuadro: 0 la congela y 1 la pone al día de golpe.
   */
  draw(follow: number): void;
  /** `a, b, wa, wb` de cada péndulo. Para comparar; la escena no lo usa. */
  read(): Promise<Float32Array | Float64Array>;
  dispose(): void;
}

export const sameWindow = (one: AngleWindow, two: AngleWindow): boolean =>
  one.a === two.a && one.b === two.b && one.span === two.span;

/**
 * Cuánta luz da un péndulo: qué tan a la derecha está su punta, de 0 a 1. Es impar en los
 * ángulos, así que una oscilación da una sola subida y una sola bajada de luz.
 */
export const pendulumLight = (a: number, b: number): number =>
  0.5 + 0.25 * (Math.sin(a) + Math.sin(b));

/** Cuánto pesa la pendiente de la luz en el relieve, por lado de ventana. */
export const RELIEF = 0.045;
/** De dónde viene la luz que marca el relieve: arriba a la izquierda. */
export const LAMP = [-0.6, 0.8] as const;
