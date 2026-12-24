/**
 * La síntesis: un golpe y una voz continua :D
 *
 * El golpe suma tres senos con las razones de una barra libre (1, 2.756, 5.404),
 * y los agudos se apagan antes, como en una lámina de metal. Es un parecido al
 * oído, no un modelo físico del instrumento :C
 */

export interface StrikeOptions {
  /** Frecuencia fundamental, en Hz. */
  frequency: number;
  /** Fuerza del golpe, de 0 a 1. */
  velocity: number;
  /** Segundos hasta apagarse. Por defecto 1.2. */
  decay?: number;
  /** Cuánto suenan los parciales agudos, de 0 a 1. Por defecto 0.5. */
  brightness?: number;
}

export interface VoiceOptions {
  /** Frecuencia, en Hz. */
  frequency: number;
  /** Volumen, de 0 a 1. */
  level: number;
}

/** Algo que está sonando y se puede cortar sin chasquido. */
export interface Sounding {
  release(): void;
}

const PARTIALS = [
  { ratio: 1, gain: 1, decay: 1 },
  { ratio: 2.756, gain: 0.5, decay: 0.45 },
  { ratio: 5.404, gain: 0.25, decay: 0.2 },
];
const ATTACK = 0.004; // s
const FLOOR = 0.0001;

/** Recorta a 0..1; lo que no es número cuenta como silencio : ) */
export function clampUnit(x: number): number {
  return Number.isNaN(x) ? 0 : Math.min(1, Math.max(0, x));
}

/** Frecuencia dentro de lo audible y por debajo de Nyquist, en Hz. */
export function clampFrequency(hz: number, sampleRate = 48000): number {
  const top = Math.min(20000, 0.45 * sampleRate);
  return Number.isFinite(hz) ? Math.min(top, Math.max(20, hz)) : 440;
}

/** Deja un golpe con todos sus valores dentro de rango. */
export function sanitizeStrike(options: StrikeOptions, sampleRate = 48000) {
  const decay = options.decay ?? 1.2;
  return {
    frequency: clampFrequency(options.frequency, sampleRate),
    velocity: clampUnit(options.velocity),
    decay: Number.isFinite(decay) ? Math.min(8, Math.max(0.03, decay)) : 1.2,
    brightness: clampUnit(options.brightness ?? 0.5),
  };
}

/**
 * Programa un golpe en el instante `when` (s). Todos sus nodos se desconectan
 * solos al terminar y entonces se llama `onEnd`.
 */
export function playStrike(
  context: BaseAudioContext,
  destination: AudioNode,
  options: StrikeOptions,
  when: number = context.currentTime,
  onEnd?: () => void,
): Sounding {
  const { frequency, velocity, decay, brightness } = sanitizeStrike(options, context.sampleRate);
  const fader = context.createGain();
  fader.connect(destination);
  const nodes: AudioNode[] = [fader];
  const oscillators: OscillatorNode[] = [];
  const peak = 0.35 * velocity ** 1.5;
  let pending = 0;

  for (const [index, partial] of PARTIALS.entries()) {
    const hz = frequency * partial.ratio;
    const weight = index === 0 ? 1 : partial.gain * brightness;
    if (hz >= 0.45 * context.sampleRate || weight === 0) continue;

    const oscillator = context.createOscillator();
    oscillator.frequency.value = hz;
    const envelope = context.createGain();
    const end = when + ATTACK + decay * partial.decay;
    envelope.gain.value = 0;
    envelope.gain.setValueAtTime(0, when);
    envelope.gain.linearRampToValueAtTime(Math.max(FLOOR, peak * weight), when + ATTACK);
    envelope.gain.exponentialRampToValueAtTime(FLOOR, end);
    // El último tramo llega a cero de verdad, para que el corte no suene :o
    envelope.gain.linearRampToValueAtTime(0, end + 0.01);
    oscillator.connect(envelope);
    envelope.connect(fader);
    oscillator.start(when);
    oscillator.stop(end + 0.02);
    nodes.push(oscillator, envelope);
    oscillators.push(oscillator);

    pending += 1;
    oscillator.onended = () => {
      pending -= 1;
      if (pending > 0) return;
      for (const node of nodes) node.disconnect();
      onEnd?.();
    };
  }

  return {
    release() {
      const now = context.currentTime;
      fader.gain.setTargetAtTime(0, now, 0.005);
      for (const oscillator of oscillators) oscillator.stop(now + 0.04);
    },
  };
}

export interface LiveVoice extends Sounding {
  set(frequency: number, level: number): void;
}

/** Voz continua: un triángulo que entra, cambia y sale con suavidad. */
export function playVoice(
  context: BaseAudioContext,
  destination: AudioNode,
  options: VoiceOptions,
  onEnd?: () => void,
): LiveVoice {
  const oscillator = context.createOscillator();
  oscillator.type = 'triangle';
  oscillator.frequency.value = clampFrequency(options.frequency, context.sampleRate);
  const envelope = context.createGain();
  envelope.gain.value = 0;
  oscillator.connect(envelope);
  envelope.connect(destination);
  oscillator.onended = () => {
    oscillator.disconnect();
    envelope.disconnect();
    onEnd?.();
  };
  const volume = (level: number) => 0.15 * clampUnit(level);
  envelope.gain.setTargetAtTime(volume(options.level), context.currentTime, 0.03);
  oscillator.start();

  return {
    set(frequency, level) {
      const now = context.currentTime;
      const hz = clampFrequency(frequency, context.sampleRate);
      oscillator.frequency.setTargetAtTime(hz, now, 0.02);
      envelope.gain.setTargetAtTime(volume(level), now, 0.03);
    },
    release() {
      const now = context.currentTime;
      envelope.gain.cancelScheduledValues(now);
      envelope.gain.setTargetAtTime(0, now, 0.02);
      // Ocho constantes de tiempo: cuando para, ya no queda nada que cortar : )
      oscillator.stop(now + 0.16);
    },
  };
}
