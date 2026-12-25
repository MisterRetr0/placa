/** Lo que se decide con números: rangos, niveles, tono y texto. Corre en Node : ) */
import type { QualityLevel } from '@placa/render';

/**
 * Hasta dónde llegan las perillas. Con estos topes la frecuencia nunca pide un modo que el
 * modelo no tenga: calcula 9 por lado y el siguiente resonaría a 81 veces la frecuencia base.
 */
export const RANGES = {
  /** Hz */
  frequency: { min: 80, max: 2000, step: 10, value: 900 },
  /** g, en el punto que más vibra. Por debajo de 1 no despega ningún grano. */
  force: { min: 0, max: 50, step: 1, value: 40 },
  /** mm */
  thickness: { min: 0.7, max: 2, step: 0.05, value: 1 },
  /** cm desde el centro */
  driver: { min: -12, max: 12, step: 0.5, value: 0 },
} as const;

/** Lado de la placa en la escena. */
export const SIDE = 3.4;

export const CAMERA = {
  distance: 8.6,
  minDistance: 3.2,
  maxDistance: 14,
  azimuth: 0.42,
  polar: 0.78,
  // Nunca por debajo: la arena se mira desde arriba.
  maxPolar: 1.42,
  target: [0, -0.12, 0],
} as const;

export interface GrainPlan {
  readonly count: number;
  /** Lado, en píxeles, del cuadro donde se pintan. */
  readonly side: number;
}

/** Cuántos granos por nivel. En el procesador, muchos menos. */
export const GRAINS: Readonly<Record<'webgpu' | 'cpu', Record<QualityLevel, GrainPlan>>> = {
  webgpu: {
    low: { count: 40_000, side: 768 },
    medium: { count: 100_000, side: 1024 },
    high: { count: 250_000, side: 1280 },
    ultra: { count: 1_000_000, side: 2048 },
  },
  cpu: {
    low: { count: 12_000, side: 512 },
    medium: { count: 40_000, side: 768 },
    high: { count: 100_000, side: 1024 },
    ultra: { count: 160_000, side: 1024 },
  },
};

/** Luz de un grano, de 0 a 1: con más granos por píxel, cada uno alumbra menos. */
export const grainInk = ({ count, side }: GrainPlan): number =>
  Math.min(1, (0.05 * side * side) / Math.max(1, count));

/**
 * Volumen del tono, de 0 a 1. A igual volumen un agudo se oye más fuerte y cansa antes, así
 * que baja con la frecuencia. Por debajo de 1 g la placa casi no se mueve y calla.
 */
export function toneLevel(frequency: number, force: number): number {
  const strength = Math.sqrt(Math.min(1, Math.max(0, force) / RANGES.force.max));
  return 0.6 * strength * Math.min(1, (250 / frequency) ** 0.45);
}

/** «4 × 2»: medias ondas a lo ancho y a lo largo del modo que más responde. */
export const modeText = ([across, along]: readonly [number, number]): string =>
  `${across} × ${along}`;

/** «1 000 000 en WebGPU». */
export const grainsText = (count: number, backend: 'webgpu' | 'cpu'): string =>
  `${String(count).replace(/\B(?=(\d{3})+$)/g, '\u00a0')} en ${backend === 'cpu' ? 'CPU' : 'WebGPU'}`;
