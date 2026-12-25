/**
 * Las cuentas del laboratorio de cuerpos, sin pantalla: cómo se lanza y cómo suena : )
 */
import {
  RIGID_MATERIALS,
  type BodySpec,
  type RigidMaterialId,
  type RigidShape,
} from '@placa/physics';
import { noteFrequency, type StrikeOptions } from '@placa/sound';
import type { Rng } from '@placa/core';
import type { CameraPose } from '../../lab.js';

/** Paso de la física, en s. */
export const STEP = 1 / 120;
/** Medio lado de la bandeja, en m. */
export const TRAY = 1.6;
/** Resistencia a rodar, en 1/s: sin ella las esferas no paran nunca. */
export const ROLLING = 0.5;
/** Cuerpos a la vez según la calidad. */
export const LIMITS = { low: 30, medium: 45, high: 80, ultra: 150 } as const;
/** Rango del tamaño (medio ancho), en m, y del descentre, en %. */
export const SIZE = { min: 0.1, max: 0.34 } as const;
export const OFFSET = { min: 0, max: 80 } as const;
/** Segundos entre los cuerpos que caen solos. */
export const RAIN_EVERY = 1.3;

export const CAMERA: CameraPose = {
  distance: 8,
  polar: 0.92,
  azimuth: 0.3,
  maxPolar: 1.45,
  target: [0, 0.35, 0],
};

export const SHAPE_CHOICES: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'mix', label: 'Surtido' },
  { id: 'sphere', label: 'Esfera' },
  { id: 'box', label: 'Caja' },
  { id: 'cylinder', label: 'Cilindro' },
  { id: 'vertebra', label: 'Vértebra' },
];

export const MATERIAL_CHOICES: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'mix', label: 'Surtido' },
  ...Object.entries(RIGID_MATERIALS).map(([id, { name }]) => ({ id, label: name })),
];

/** Lo que dicen los mandos. `offset` en % y `size` en m. */
export interface Recipe {
  readonly shape: string;
  readonly material: string;
  readonly size: number;
  readonly offset: number;
}

const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

/** Forma, material y tamaño del siguiente cuerpo. Con «Surtido» decide el azar. */
export function nextKind(
  recipe: Recipe,
  rng: Rng,
): Pick<BodySpec, 'shape' | 'material' | 'size' | 'offset'> {
  const shape = (
    recipe.shape === 'mix' ? pick(SHAPE_CHOICES.slice(1), rng).id : recipe.shape
  ) as RigidShape;
  const material = (
    recipe.material === 'mix' ? pick(MATERIAL_CHOICES.slice(1), rng).id : recipe.material
  ) as RigidMaterialId;
  // El surtido también varía un poco de tamaño: la pila queda menos pareja : )
  const spread = recipe.shape === 'mix' ? 0.8 + 0.4 * rng() : 1;
  return { shape, material, size: recipe.size * spread, offset: recipe.offset / 100 };
}

/** Segundos que tarda en llegar un lanzamiento. */
const FLIGHT = 0.45;

/**
 * Posición y velocidad para que un cuerpo lanzado desde el lado `from` (vector horizontal
 * unitario, en x y z) llegue a `target` en 0.45 s. `size` en m.
 */
export function throwAt(
  target: readonly [number, number],
  from: readonly [number, number],
  size: number,
  gravity = 9.81,
): { position: [number, number, number]; velocity: [number, number, number] } {
  // Las paredes son de verdad: el cuerpo sale y llega dentro de la bandeja.
  const inside = (v: number): number => Math.min(TRAY - 1.3 * size, Math.max(1.3 * size - TRAY, v));
  const goal = [inside(target[0]), size, inside(target[1])];
  const start: [number, number, number] = [
    inside(goal[0] + 1.2 * from[0]),
    1.8,
    inside(goal[2] + 1.2 * from[1]),
  ];
  return {
    position: start,
    velocity: [
      (goal[0] - start[0]) / FLIGHT,
      (goal[1] - start[1]) / FLIGHT + (gravity * FLIGHT) / 2,
      (goal[2] - start[2]) / FLIGHT,
    ],
  };
}

/** Un cuerpo que cae solo desde arriba, con un poco de giro. */
export function dropFromAbove(
  size: number,
  rng: Rng,
): { position: [number, number, number]; spin: [number, number, number] } {
  const span = TRAY - 2 * size;
  const around = (): number => (rng() - 0.5) * 2;
  return {
    position: [around() * span * 0.7, 2 + rng() * 0.5, around() * span * 0.7],
    spin: [around() * 4, around() * 4, around() * 4],
  };
}

/** El timbre de cada material: tono de 20 kg (Hz), brillo y segundos que dura. */
const TIMBRE: Readonly<Record<RigidMaterialId, readonly [number, number, number]>> = {
  steel: [520, 0.9, 1.6],
  wood: [240, 0.25, 0.22],
  rubber: [130, 0.05, 0.16],
  glass: [880, 0.65, 1.1],
  bone: [340, 0.4, 0.35],
};

/**
 * El golpe de un cuerpo de `mass` kg que cambió `speed` m/s. Lo pesado suena más grave
 * (el tono cae con la raíz cuarta de la masa) y más fuerte.
 */
export function strikeTone(material: RigidMaterialId, mass: number, speed: number): StrikeOptions {
  const [root, brightness, decay] = TIMBRE[material];
  const degree = Math.round(-5 * Math.log2((mass / 20) ** 0.25));
  return {
    frequency: noteFrequency('pentatonic', degree, root),
    velocity: Math.min(1, speed / 5) * (0.4 + 0.6 * Math.min(1, Math.sqrt(mass / 200))),
    brightness,
    decay,
  };
}
