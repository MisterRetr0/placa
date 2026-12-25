/**
 * El contrato de un laboratorio : )
 *
 * Un laboratorio describe sus mandos con datos y crea una instancia. El núcleo dibuja los
 * mandos, lleva el tiempo y la calidad y llama a la instancia; no conoce ningún nombre.
 * Vive en la app porque une `render` y `sound`, que entre sí no se conocen.
 */
import type { Rng } from '@placa/core';
import type {
  Attractor,
  Compute,
  OrbitOptions,
  QualityLevel,
  QualitySettings,
  Stage,
} from '@placa/render';
import type { SoundEngine } from '@placa/sound';
import type { Ray } from 'three';

export interface KnobParam {
  readonly kind: 'knob';
  readonly id: string;
  readonly label: string;
  /** Rango y escalón, en la unidad de `unit`. */
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** Valor inicial. */
  readonly value: number;
  readonly unit?: string;
  /** Valores con nombre a los que se imanta la perilla, como los planetas. */
  readonly detents?: readonly { readonly value: number; readonly label: string }[];
}

export interface SwitchParam {
  readonly kind: 'switch';
  readonly id: string;
  readonly label: string;
  readonly value: boolean;
}

export interface ChoiceParam {
  readonly kind: 'choice';
  readonly id: string;
  readonly label: string;
  readonly options: readonly { readonly id: string; readonly label: string }[];
  /** El `id` de la opción inicial. */
  readonly value: string;
}

export type Param = KnobParam | SwitchParam | ChoiceParam;
export type ParamValue = Param['value'];

/** Un botón: soltar, reiniciar, lanzar. */
export interface Action {
  readonly id: string;
  readonly label: string;
}

/** Una medida en vivo. Los `id` se mantienen de una llamada a otra. */
export interface Gauge {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly unit?: string;
  /** Decimales que se muestran. Por defecto 2. */
  readonly digits?: number;
  /** Para lo que se dice con palabras: si está, se muestra en vez de `value`. */
  readonly text?: string;
}

/** Desde dónde se abre la cámara. Distancia en unidades de la escena y ángulos en radianes. */
export type CameraPose = OrbitOptions & { readonly distance: number };

/** La parte del escenario que un laboratorio puede tocar. El resto es del núcleo. */
export type LabStage = Pick<
  Stage,
  | 'scene'
  | 'camera'
  | 'orbit'
  | 'renderer'
  | 'film'
  | 'palette'
  | 'reducedMotion'
  | 'add'
  | 'remove'
  | 'createBody'
  | 'createTrail'
  | 'createParticles'
>;

export interface LabContext {
  readonly stage: LabStage;
  readonly sound: Pick<SoundEngine, 'strike' | 'voice'>;
  /** Azar con semilla: el laboratorio abre igual cada vez. */
  readonly rng: Rng;
  /** Valor de cada parámetro, por su `id`. Son los de la persona si ya estuvo aquí. */
  readonly values: Readonly<Record<string, ParamValue>>;
  /**
   * Mueve un mando desde la escena, por ejemplo al tocarla: la perilla gira, se recuerda y
   * llega a `onParam` como si la hubiera movido la persona.
   */
  setParam(id: string, value: ParamValue): void;
  /**
   * Un dispositivo de WebGPU, o nada si no hay o se pidió `?backend=cpu`. Quien lo use lleva
   * siempre su versión en CPU, que es la referencia, y lo suelta con `dispose()`.
   */
  compute(): Promise<Compute | undefined>;
  /** Pide permiso para un destello y lo anota: nunca más de tres por segundo real : ) */
  flash(): boolean;
  /**
   * Se aborta si la persona cambia de laboratorio. Una carga lenta lo revisa después de cada
   * `await` y no agrega nada a la escena si ya no hace falta.
   */
  readonly signal: AbortSignal;
}

export interface LabInstance {
  /** Avanza `dt` segundos simulados. No se llama en pausa. */
  update(dt: number): void;
  /** Medidas en vivo, al menos una. */
  readouts(): readonly Gauge[];
  onParam?(id: string, value: ParamValue): void;
  onAction?(id: string): void;
  /** Un toque sin arrastre sobre la escena, como rayo que sale de la cámara. */
  onTap?(ray: Ray): void;
  /** Cuerpos que hunden la cuadrícula. Se lee en cada cuadro: devuelve el mismo arreglo. */
  attractors?(): readonly Attractor[];
  /**
   * En cada cuadro, antes de dibujar y también en pausa, con la cámara ya puesta. Para quien
   * pinta por su cuenta, como un cálculo en WebGPU.
   */
  draw?(): void;
  /** Al crear la instancia y cada vez que cambia el nivel de calidad. */
  onQuality?(settings: QualitySettings, level: QualityLevel): void;
  /** Cifras para `window.placa()`, como `particles` y `contacts`. */
  stats?(): Readonly<Record<string, number>>;
  /** Libera todo lo que puso en la escena y detiene sus voces. */
  dispose(): void;
}

export interface LabDefinition {
  /** Va en la URL (`#frasco`): minúsculas, números y guiones. */
  readonly id: string;
  readonly name: string;
  /** Lugar en el selector: de menor a mayor, y a igualdad por nombre. */
  readonly order: number;
  /** Una frase que se ve junto al selector. */
  readonly blurb: string;
  /** Qué se ve, para quien no mira el lienzo. */
  readonly description: string;
  readonly params: readonly Param[];
  readonly actions?: readonly Action[];
  readonly camera: CameraPose;
  /** Puede tardar: ahí se cargan con `import()` el WASM o el código pesado. */
  create(ctx: LabContext): LabInstance | Promise<LabInstance>;
}
