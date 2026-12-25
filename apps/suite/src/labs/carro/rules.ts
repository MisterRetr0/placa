/**
 * Las reglas de la escena, sin navegador: rangos, tinte, textos y sonido : )
 *
 * Están aparte para probarlas en Node, sobre todo lo que cuida de no destellar.
 */
import { FlashLimiter } from '../../flash.js';

/** Paso de la física, en segundos: los resortes del carro son duros. */
export const STEP = 1 / 480;

/**
 * Topes de las perillas, sacados de un barrido con `sweep`: dentro de ellos ningún número se
 * rompe y el chasis, si golpea el suelo, vuelve a salir.
 */
export const RANGES = {
  /** Velocidad de cada rueda, en m/s. */
  wheel: { min: -3, max: 3 },
  /** En m/s², de la Luna a Júpiter. */
  gravity: { min: 1.6, max: 25 },
  /** Amplitud de las colinas, en m. */
  relief: { min: 0, max: 0.5 },
  /** En kg. Más pesado hundiría los resortes hasta raspar en Júpiter :C */
  mass: { min: 10, max: 50 },
  /** Centro de masa respecto al eje motriz, en m. */
  comForward: { min: -0.3, max: 0.3 },
  comHeight: { min: -0.12, max: 0.6 },
} as const;

/** Los suelos, con el nombre que tienen en el modelo. */
export const GROUND_CHOICES = [
  { id: 'asfalto', label: 'Asfalto' },
  { id: 'hielo', label: 'Hielo' },
  { id: 'arena', label: 'Arena' },
  { id: 'lodo', label: 'Lodo' },
  { id: 'regolito', label: 'Regolito' },
] as const;

export const CAMERA = {
  distance: 4.6,
  minDistance: 3,
  maxDistance: 12,
  azimuth: 0.55,
  polar: 1.05,
  // Nunca por debajo del suelo: desde ahí el relieve no se entiende.
  maxPolar: 1.42,
  target: [0, 0.3, 0],
} as const;

/** Deslizamiento (m/s) desde el que una rueda cuenta como que resbala, y donde deja de hacerlo. */
const SLIDES = 0.25;
const GRIPS = 0.15;
/** Segundos que tarda el tinte en entrar y en salir: nunca de golpe. */
const RISE = 0.15;
const FALL = 0.35;
/** Lo menos que se queda encendido, en segundos: un resbalón de un cuadro no parpadea. */
const HOLD = 0.3;

/**
 * El tinte de una rueda: con histéresis, en rampa y sin volver a encenderse antes de 0.4 s de
 * reloj real, por mucho que tiemble el deslizamiento (WCAG 2.3.1) : )
 */
export class SlipTint {
  /** De 0 a 1. */
  level = 0;
  /** Si la rueda está resbalando, para el texto. */
  on = false;
  private held = 0;
  private readonly limiter = new FlashLimiter();

  /** `slip` en m/s, `dt` en segundos y `now` en segundos reales. */
  update(slip: number, dt: number, now: number): void {
    this.held += dt;
    if (!this.on && slip > SLIDES && this.limiter.allow(now)) {
      this.on = true;
      this.held = 0;
    } else if (this.on && slip < GRIPS && this.held >= HOLD) this.on = false;
    this.level = this.on
      ? Math.min(1, this.level + dt / RISE)
      : Math.max(0, this.level - dt / FALL);
  }

  reset(): void {
    this.level = 0;
    this.on = false;
  }
}

/** Coseno de inclinación bajo el cual el carro se da por volcado (unos 60°). */
export const OVERTURNED = 0.5;

/** Lo que le pasa al carro, en palabras. */
export function statusText(upright: number, load: number, left: boolean, right: boolean): string {
  if (upright < OVERTURNED) return 'Volcado';
  if (load <= 0) return 'En el aire';
  if (left && right) return 'Resbalan las dos';
  if (left) return 'Resbala la izquierda';
  if (right) return 'Resbala la derecha';
  return 'Con agarre';
}

/** Reparto del peso en porcentajes de lo que de verdad toca el suelo. */
export function sharesText(names: readonly string[], loads: readonly number[]): string {
  const total = loads.reduce((sum, n) => sum + n, 0);
  if (total <= 0) return 'en el aire';
  return loads.map((n, i) => `${names[i]} ${Math.round((100 * n) / total)} %`).join(' · ');
}

/** Separación (m) con la que el contorno vuelve a salir desde el carro. */
export const TOO_FAR = 5;
/** Segundos volcado antes de reiniciar solo. */
export const GIVE_UP = 6;

/**
 * Para no perderse: si el contorno se fue lejos, vuelve junto al carro; si el carro lleva
 * rato volcado, se empieza de nuevo : )
 */
export class Rescue {
  private down = 0;

  update(dt: number, separation: number, upright: number): 'sync' | 'reset' | undefined {
    this.down = upright < OVERTURNED ? this.down + dt : 0;
    if (this.down >= GIVE_UP) {
      this.down = 0;
      return 'reset';
    }
    return separation > TOO_FAR ? 'sync' : undefined;
  }

  reset(): void {
    this.down = 0;
  }
}

/** Zumbido de un motor según la velocidad de su rueda (m/s): frecuencia en Hz y nivel 0..1. */
export function motorTone(speed: number, base: number): { frequency: number; level: number } {
  const fast = Math.min(1, Math.abs(speed) / RANGES.wheel.max);
  return {
    frequency: base * (1 + 2.4 * fast),
    level: fast < 0.01 ? 0 : 0.12 + 0.3 * fast,
  };
}

/**
 * Chirrido del deslizamiento: dos tonos agudos que se rozan. No hay generador de ruido, así
 * que es una imitación :C `slip` en m/s, `amount` es el tinte y `jitter` va de 0 a 1.
 */
export function chirpTone(
  slip: number,
  amount: number,
  jitter: number,
): { frequency: number; level: number } {
  return {
    frequency: 1250 + 90 * Math.min(4, slip) + 160 * jitter,
    level: amount * Math.min(0.22, 0.08 + 0.07 * slip),
  };
}
