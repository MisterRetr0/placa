/**
 * El limitador: nada sale más fuerte que el techo : )
 *
 * Primero un compresor baja los montones con suavidad; como su ataque deja
 * pasar picos, detrás va un WaveShaper cuya curva no llega nunca al techo. Va
 * sin sobremuestreo a propósito, porque sus filtros podrían rebasarlo :o
 */

/** Techo por defecto, en amplitud de escala completa (cerca de -1 dBFS). */
export const DEFAULT_CEILING = 0.89;
/** Fracción del techo hasta la que la curva es una recta. */
const KNEE = 0.7;
/** Segundos que tarda el silencio en entrar o salir, para no chasquear. */
const MUTE_RAMP = 0.03;

export function clampCeiling(ceiling: number): number {
  return Number.isFinite(ceiling) ? Math.min(0.99, Math.max(0.01, ceiling)) : DEFAULT_CEILING;
}

/** Recta hasta la rodilla y luego una tangente hiperbólica que roza el techo. */
export function softClip(x: number, ceiling: number = DEFAULT_CEILING): number {
  const knee = KNEE * ceiling;
  const size = Math.abs(x);
  if (size <= knee) return x;
  const room = ceiling - knee;
  return Math.sign(x) * (knee + room * Math.tanh((size - knee) / room));
}

/**
 * Tabla para el WaveShaper sobre entradas de -1 a 1. Lo que llega más allá toma
 * el valor del extremo, así que el techo vale para cualquier entrada :D
 */
export function ceilingCurve(ceiling: number = DEFAULT_CEILING, size = 2049) {
  const top = clampCeiling(ceiling);
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i++) curve[i] = softClip((2 * i) / (size - 1) - 1, top);
  return curve;
}

export interface MasterChainOptions {
  /** Techo de la salida, en amplitud (0 a 1, sin llegar a 1). */
  ceiling?: number;
  muted?: boolean;
  /** A dónde conectar; por defecto `context.destination`. */
  destination?: AudioNode;
}

export interface MasterChain {
  /** Aquí se conectan las fuentes. */
  readonly input: AudioNode;
  readonly ceiling: number;
  setMuted(muted: boolean): void;
  disconnect(): void;
}

/** Monta compresor, techo y silencio. Sirve también en un OfflineAudioContext. */
export function createMasterChain(
  context: BaseAudioContext,
  options: MasterChainOptions = {},
): MasterChain {
  const ceiling = clampCeiling(options.ceiling ?? DEFAULT_CEILING);

  const input = context.createGain();
  input.gain.value = 0.8;

  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -18; // dB
  compressor.knee.value = 12; // dB
  compressor.ratio.value = 12;
  compressor.attack.value = 0.003; // s
  compressor.release.value = 0.2; // s

  const shaper = context.createWaveShaper();
  shaper.curve = ceilingCurve(ceiling);
  shaper.oversample = 'none';

  // El silencio va al final y solo atenúa, así que no puede romper el techo : )
  const output = context.createGain();
  output.gain.value = options.muted ? 0 : 1;

  input.connect(compressor);
  compressor.connect(shaper);
  shaper.connect(output);
  output.connect(options.destination ?? context.destination);

  return {
    input,
    ceiling,
    setMuted(muted) {
      const now = context.currentTime;
      output.gain.cancelScheduledValues(now);
      output.gain.setValueAtTime(output.gain.value, now);
      output.gain.linearRampToValueAtTime(muted ? 0 : 1, now + MUTE_RAMP);
    },
    disconnect() {
      for (const node of [input, compressor, shaper, output]) node.disconnect();
    },
  };
}
