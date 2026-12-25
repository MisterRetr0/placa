/** Lo que se decide con números: rangos, niveles, ventana, tono y texto. Corre en Node : ) */
import { WHOLE_MAP, wrapAngle, type AngleWindow } from '@placa/physics';
import type { QualityLevel } from '@placa/render';

export const DEGREE = Math.PI / 180;

export const RANGES = {
  /** Grados desde la vertical de abajo. */
  upper: { min: -180, max: 180, step: 0.5, value: 112 },
  lower: { min: -180, max: 180, step: 0.5, value: -64 },
  /** Péndulos que se sueltan, contando el elegido. */
  twins: { min: 2, max: 12, step: 1, value: 8 },
} as const;

/** Diferencia entre un gemelo y el siguiente. El `id` es la cifra, en grados. */
export const DIFFERENCES = [
  { id: '1', label: '1°' },
  { id: '0.1', label: '0.1°' },
  { id: '0.01', label: '0.01°' },
  { id: '0.001', label: '0.001°' },
  { id: '0.000001', label: 'Una millonésima de grado' },
] as const;

export const ZOOMS = [
  { id: '1', label: '1×, entero' },
  { id: '4', label: '4×' },
  { id: '16', label: '16×' },
  { id: '64', label: '64×' },
  { id: '256', label: '256×' },
] as const;

export const CAMERA = {
  distance: 9.8,
  minDistance: 2.6,
  maxDistance: 16,
  azimuth: -0.16,
  polar: 1.46,
  minPolar: 0.5,
  maxPolar: 2.4,
  target: [0, 0, 0],
} as const;

export interface FieldPlan {
  /** Péndulos por lado. */
  readonly side: number;
  /** Paso de integración, en segundos simulados. */
  readonly dt: number;
  /** Pasos de más por cuadro mientras el mapa se pone al día tras un aumento. */
  readonly rush: number;
  /** Hasta qué edad se pone al día, en segundos: más allá el caos ya es grano parejo. */
  readonly reach: number;
}

const gpu = (side: number, rush: number): FieldPlan => ({ side, dt: 1 / 240, rush, reach: 20 });
/** En el procesador el paso es el doble: la energía deriva más, pero sigue bajo el 0.1 %. */
const cpu = (side: number, rush: number): FieldPlan => ({ side, dt: 1 / 120, rush, reach: 6 });

/** Cuántos péndulos por nivel. En el procesador, muchos menos. */
export const PLANS: Readonly<Record<'webgpu' | 'cpu', Record<QualityLevel, FieldPlan>>> = {
  webgpu: {
    low: gpu(384, 24),
    medium: gpu(448, 24),
    high: gpu(640, 16),
    ultra: gpu(2048, 24),
  },
  cpu: {
    low: cpu(96, 5),
    medium: cpu(128, 3),
    high: cpu(144, 2),
    ultra: cpu(144, 2), // más no cabe con holgura en un hilo :C
  },
};

/** Segundos de reloj que tarda la luz del mapa en seguir a los péndulos. Ver `plate.ts`. */
export const LIGHT_LAG = 0.16;

/** Qué se ve con un aumento: centrado en el punto, o el mapa entero. */
export const zoomWindow = (a: number, b: number, zoom: number): AngleWindow =>
  zoom <= 1 ? WHOLE_MAP : { a, b, span: WHOLE_MAP.span / zoom };

/** Dónde cae un punto en una ventana: 0 y 1 son las orillas. */
export const toWindow = (window: AngleWindow, a: number, b: number): [u: number, v: number] => [
  wrapAngle(a - window.a) / window.span + 0.5,
  wrapAngle(b - window.b) / window.span + 0.5,
];

/** Los ángulos de un lugar de la ventana, entre −π y π. */
export const fromWindow = (window: AngleWindow, u: number, v: number): [a: number, b: number] => [
  wrapAngle(window.a + (u - 0.5) * window.span),
  wrapAngle(window.b + (v - 0.5) * window.span),
];

/** La ventana a medio camino, con `t` de 0 a 1. El aumento avanza parejo, por veces. */
export function betweenWindows(from: AngleWindow, to: AngleWindow, t: number): AngleWindow {
  const span = from.span * (to.span / from.span) ** t;
  const change = to.span - from.span;
  const share = Math.abs(change) < 1e-9 ? t : (span - from.span) / change;
  return {
    a: from.a + wrapAngle(to.a - from.a) * share,
    b: from.b + wrapAngle(to.b - from.b) * share,
    span,
  };
}

/** Arranque y frenada suaves, de 0 a 1. */
export const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Cuánto distan dos péndulos, en radianes: la varilla que más se apartó. Como mucho, π. */
export const apart = (a1: number, b1: number, a2: number, b2: number): number =>
  Math.max(Math.abs(wrapAngle(a1 - a2)), Math.abs(wrapAngle(b1 - b2)));

/** A partir de aquí ya se ven como dos péndulos distintos: 10°. */
export const SPLIT = 10 * DEGREE;

/** Frecuencia central del coro, en Hz: un la grave. */
const ROOT = 110;
/** Semitonos entre lo más bajo y lo más alto que llega una punta. */
const SPREAD = 10;

/**
 * La nota de un gemelo sale de la altura de su punta, de −1 (abajo) a 1 (arriba). Dos en el
 * mismo sitio dan la misma nota: el unísono y la disonancia son la separación, sin trucos.
 */
export const twinPitch = (height: number): number => ROOT * 2 ** ((height * SPREAD) / 2 / 12);

/** Volumen de cada voz, de 0 a 1: el coro entero suena parecido con 2 gemelos que con 12. */
export const twinLevel = (count: number, speed: number): number =>
  (0.55 / count ** 0.6) * Math.min(1, 0.25 + speed / 6);

/** «×12 400». */
export function growthText(growth: number): string {
  if (!Number.isFinite(growth)) return '×1';
  const digits = growth < 10 ? growth.toFixed(1) : String(Math.round(growth));
  return `×${grouped(digits)}`;
}

/** «4.2 s», y mientras siguen juntos, «4.2 s y sigue». */
export const togetherText = (time: number, split: number | undefined): string =>
  `${(split ?? time).toFixed(1)} s${split === undefined ? ' y sigue' : ''}`;

/** «4 194 304 en WebGPU». */
export const pendulumsText = (count: number, backend: 'webgpu' | 'cpu'): string =>
  `${grouped(String(count))} en ${backend === 'cpu' ? 'CPU' : 'WebGPU'}`;

const grouped = (digits: string): string => digits.replace(/\B(?=(\d{3})+(\.|$))/g, '\u00a0');
