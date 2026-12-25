/**
 * Niveles de calidad y el piloto automático que los elige : )
 *
 * Todo aquí son datos y cuentas, sin DOM ni reloj: se le dan los intervalos entre
 * cuadros y responde qué nivel usar, así que se prueba en Node :D
 *
 * Aproximación: solo se miran los cuadros por segundo. En una pantalla de 60 Hz no se
 * ve cuánto margen sobra, por eso subir es probar y, si no aguanta, volver :C
 */
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';
export type QualityChoice = 'auto' | QualityLevel;

/** De menor a mayor. */
export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

export const QUALITY_NAMES: Readonly<Record<QualityChoice, string>> = {
  auto: 'Automático',
  low: 'Bajo',
  medium: 'Medio',
  high: 'Alto',
  ultra: 'Ultra',
};

/** Cuánto se puede dibujar. Lo usa `Stage.setQuality`. */
export interface PixelBudget {
  /** Tope de píxeles reales por píxel de CSS. */
  readonly maxPixelRatio: number;
  /** Densidad deseada aunque la pantalla tenga menos: por encima de ella hay supermuestreo. */
  readonly supersample: number;
  /** Tope de píxeles reales por cuadro. */
  readonly maxPixels: number;
  /** Densidad de la que no baja el tope por área: menos se vería borroso. */
  readonly minPixelRatio: number;
  /** Fuerza del grano de película, de 0 (sin grano) a 1. */
  readonly grain: number;
}

export interface QualitySettings extends PixelBudget {
  /** Granos de polvo en la nube de partículas. */
  readonly particles: number;
  /** Capas interiores visibles en cada cuerpo. */
  readonly layers: number;
  /** Fracción de la estela que se ve, de 0 a 1. */
  readonly trail: number;
}

export const QUALITY: Readonly<Record<QualityLevel, QualitySettings>> = {
  low: {
    maxPixelRatio: 1,
    supersample: 1,
    maxPixels: 1.1e6,
    minPixelRatio: 0.7,
    grain: 0,
    particles: 3_000,
    layers: 0,
    trail: 0.4,
  },
  medium: {
    maxPixelRatio: 1.25,
    supersample: 1,
    maxPixels: 2.1e6,
    minPixelRatio: 0.85,
    grain: 1,
    particles: 20_000,
    layers: 1,
    trail: 0.7,
  },
  high: {
    maxPixelRatio: 2,
    supersample: 1.25,
    maxPixels: 4.2e6,
    minPixelRatio: 1,
    grain: 1,
    particles: 200_000,
    layers: 2,
    trail: 1,
  },
  // Dos muestras por lado: hace de antialias sin recrear el contexto :D
  ultra: {
    maxPixelRatio: 2,
    supersample: 2,
    maxPixels: 8.3e6,
    minPixelRatio: 1,
    grain: 1,
    particles: 3_000_000,
    layers: 3,
    trail: 1,
  },
};

export interface FrameStats {
  /** Cuadros por segundo de la ventana, sin los tirones sueltos. */
  readonly fps: number;
  /** Lo que duró la ventana, en segundos. */
  readonly seconds: number;
}

/** Duración de una ventana de medida, en ms. */
const WINDOW_MS = 1000;
/** Un intervalo más largo que esto es una pausa (otra pestaña, depurador), no un cuadro. */
const GAP_MS = 500;

/** Junta intervalos entre cuadros y cada segundo dice a cuánto va. */
export class FrameMeter {
  private intervals: number[] = [];
  private total = 0;

  /** `ms` desde el cuadro anterior. Devuelve las cifras cuando se completa una ventana. */
  push(ms: number): FrameStats | undefined {
    if (!(ms > 0)) return undefined;
    if (ms > GAP_MS) {
      this.reset();
      return undefined;
    }
    this.intervals.push(ms);
    this.total += ms;
    if (this.total < WINDOW_MS || this.intervals.length < 4) return undefined;
    // Se quita el 5 % más lento (al menos uno): un tirón aislado no dice nada : )
    const sorted = this.intervals.sort((a, b) => a - b);
    const kept = sorted.slice(0, sorted.length - Math.max(1, Math.floor(sorted.length * 0.05)));
    const mean = kept.reduce((sum, x) => sum + x, 0) / kept.length;
    const stats = { fps: 1000 / mean, seconds: this.total / 1000 };
    this.reset();
    return stats;
  }

  /** Llamar al ocultarse la pestaña: lo medido a medias ya no vale. */
  reset(): void {
    this.intervals = [];
    this.total = 0;
  }
}

/** Menos de esto es no llegar a 60. */
const SLOW_FPS = 55;
/** Con esto o más se llega, y vale la pena probar el nivel de arriba. */
const GOOD_FPS = 58;
/** Tan lento que no hace falta esperar otra ventana. */
const AWFUL_FPS = 40;
/** Ventanas lentas seguidas para bajar. */
const SLOW_WINDOWS = 2;
/** Ventanas buenas seguidas para subir. */
const GOOD_WINDOWS = 5;
/** Ventanas que no se juzgan al abrir: compilar sombreadores y arrancar siempre da tirones. */
const WARMUP_WINDOWS = 3;
/** Espera tras un fallo antes de reintentar, en segundos; se duplica cada vez. */
const FIRST_BLOCK = 60;
const LONGEST_BLOCK = 960;

export class AutoQuality {
  private index: number;
  private slow = 0;
  private good = 0;
  /** Ventanas por dejar pasar. Tras un cambio es una: trae el costo del cambio. */
  private settling = WARMUP_WINDOWS;
  /** Acaba de subir: a la primera ventana lenta se regresa. */
  private probation = 0;
  private clock = 0;
  private readonly blockedUntil = QUALITY_LEVELS.map(() => 0);
  private readonly failures = QUALITY_LEVELS.map(() => 0);

  private readonly top: number;

  /** `ceiling` es hasta dónde se atreve a probar; a mano se puede elegir cualquiera. */
  constructor(initial: QualityLevel = 'medium', ceiling: QualityLevel = 'ultra') {
    this.top = QUALITY_LEVELS.indexOf(ceiling);
    this.index = Math.min(this.top, QUALITY_LEVELS.indexOf(initial));
  }

  get level(): QualityLevel {
    return QUALITY_LEVELS[this.index];
  }

  /** Devuelve el nivel nuevo si hay que cambiar. */
  observe({ fps, seconds }: FrameStats): QualityLevel | undefined {
    this.clock += seconds;
    if (this.settling > 0) {
      this.settling -= 1;
      return undefined;
    }
    const onTrial = this.probation > 0;
    if (onTrial) this.probation -= 1;
    this.slow = fps < SLOW_FPS ? this.slow + 1 : 0;
    this.good = fps >= GOOD_FPS ? this.good + 1 : 0;

    const drop = this.slow >= (onTrial || fps < AWFUL_FPS ? 1 : SLOW_WINDOWS);
    if (drop && this.index > 0) {
      const wait = Math.min(LONGEST_BLOCK, FIRST_BLOCK * 2 ** this.failures[this.index]);
      this.failures[this.index] += 1;
      this.blockedUntil[this.index] = this.clock + wait;
      return this.moveTo(this.index - 1, 0);
    }
    const next = this.index + 1;
    if (this.good >= GOOD_WINDOWS && next <= this.top && this.clock >= this.blockedUntil[next]) {
      return this.moveTo(next, GOOD_WINDOWS);
    }
    return undefined;
  }

  private moveTo(index: number, probation: number): QualityLevel {
    this.index = index;
    this.probation = probation;
    this.slow = 0;
    this.good = 0;
    this.settling = 1;
    return this.level;
  }
}
