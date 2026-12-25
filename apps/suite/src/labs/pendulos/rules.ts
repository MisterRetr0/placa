/**
 * Las reglas de la escena, sin navegador: medidas, tinte y cupo de notas : )
 *
 * Están aparte para probarlas en Node, sobre todo lo que cuida de no destellar.
 */
import { FlashLimiter } from '../../flash.js';

export const MAX_PENDULUMS = 32;

/** Medidas de la escena, en sus unidades. */
export const LAYOUT = {
  /** Largo dibujado del péndulo más largo. */
  reach: 3.6,
  /** Altura de la barra. */
  pivot: 2.1,
  /** Profundidad que ocupan todos. */
  depth: 5,
  /** Radio de una lenteja. */
  bob: 0.17,
  /** Radio de su centro, lo único que se tiñe. */
  core: 0.085,
  /** Altura del disco y sus radios. */
  disc: -2,
  inner: 0.7,
  outer: 3,
} as const;

export const CAMERA = {
  distance: 13,
  // Sin acercarse de más: así lo teñido nunca ocupa lo suficiente para ser un destello.
  minDistance: 9.5,
  azimuth: 0.6,
  polar: 1.02,
  target: [0, -0.3, 0],
} as const;

/** Segundos en que el tinte entra: nunca de golpe. */
const RISE = 0.12;

/**
 * El tinte de una lenteja: entra y sale en rampa, y no vuelve a encenderse antes de 0.4 s
 * de reloj real, por rápido que cruce (WCAG 2.3.1) : )
 */
export class Glow {
  /** De 0 a 1. */
  level = 0;
  private rising = false;
  private readonly limiter = new FlashLimiter();

  /** `now` en segundos reales. */
  trigger(now: number): void {
    if (this.limiter.allow(now)) this.rising = true;
  }

  /** `dt` en segundos; `fade`, lo que tarda en apagarse. */
  advance(dt: number, fade: number): void {
    if (this.rising) {
      this.level = Math.min(1, this.level + dt / RISE);
      this.rising = this.level < 1;
    } else this.level = Math.max(0, this.level - dt / fade);
  }

  reset(): void {
    this.level = 0;
    this.rising = false;
  }
}

/**
 * Cupo de notas: cuando decenas cruzan a la vez suenan unas pocas, no un golpe de ruido :C
 * El contador de notas sigue contando todos los cruces.
 */
export class NoteBudget {
  private saved: number;
  private last = -Infinity;

  constructor(
    /** Notas por segundo. */
    readonly rate = 28,
    /** Las que pueden sonar juntas. */
    readonly burst = 6,
  ) {
    this.saved = burst;
  }

  /** `now` en segundos reales. */
  take(now: number): boolean {
    this.saved = Math.min(this.burst, this.saved + Math.max(0, now - this.last) * this.rate);
    this.last = now;
    if (this.saved < 1) return false;
    this.saved -= 1;
    return true;
  }
}
