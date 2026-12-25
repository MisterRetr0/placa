/** Lo que la escena pide a la arena, la calcule quien la calcule : ) */
import type { Texture } from 'three';
import type { GrainPlan } from './rules.js';

/** Barras de la distribución de |amplitud| bajo los granos. */
export const BINS = 64;

export interface GrainStats {
  /** Amplitud media bajo los granos, de 0 a 1. */
  readonly amplitude: number;
  /** Granos en cada tramo de |amplitud|, de 0 a 1 en `BINS` partes. */
  readonly histogram: readonly number[];
}

export interface Grains {
  readonly backend: 'webgpu' | 'cpu';
  readonly count: number;
  /** Granos por píxel: en rojo los que reposan y en verde los que van por el aire. */
  readonly texture: Texture;
  /** Pide avanzar pasos de `SAND_STEP`. Se hacen al dibujar. */
  step(steps: number): void;
  /** La placa cambió de forma de vibrar o de fuerza (0 a 1). */
  setPlate(field: Float32Array, drive: number): void;
  /** Cambia cuántos granos hay sin perder la figura. */
  resize(plan: GrainPlan): void;
  /** Los reparte al azar. */
  scatter(): void;
  /** Hace los pasos pedidos y pinta la textura. */
  draw(): void;
  /** Mide cómo va la figura. En WebGPU tarda unos cuadros en llegar. */
  measure(): Promise<GrainStats>;
  dispose(): void;
}
