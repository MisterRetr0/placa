/**
 * El motor de sonido: contexto, limitador y tope de polifonía : )
 *
 * Nada suena hasta que `resume()` se llama desde un gesto de la persona. Antes
 * de eso los golpes se descartan y las voces esperan.
 */
import { createMasterChain, type MasterChain } from './limiter.js';
import {
  playStrike,
  playVoice,
  sanitizeStrike,
  type LiveVoice,
  type Sounding,
  type StrikeOptions,
  type VoiceOptions,
} from './synth.js';

export interface SoundEngineOptions {
  /** Techo de la salida, en amplitud (menor que 1). */
  ceiling?: number;
  /** Golpes sonando a la vez; uno más corta el más antiguo. Por defecto 32. */
  maxStrikes?: number;
  /** Voces continuas a la vez. Por defecto 16. */
  maxVoices?: number;
  muted?: boolean;
}

export interface Voice {
  set(frequency: number, level: number): void;
  stop(): void;
}

export interface SoundEngine {
  /** Llamar desde un clic, toque o tecla. Devuelve si el audio quedó andando. */
  resume(): Promise<boolean>;
  strike(options: StrikeOptions): void;
  voice(options: VoiceOptions): Voice;
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  /** Golpes y voces vivos ahora mismo. */
  readonly activeCount: number;
  dispose(): void;
}

interface VoiceSlot extends VoiceOptions {
  live?: LiveVoice;
}

export function createSoundEngine(options: SoundEngineOptions = {}): SoundEngine {
  const maxStrikes = Math.max(1, options.maxStrikes ?? 32);
  const maxVoices = Math.max(1, options.maxVoices ?? 16);
  // Un Set recuerda el orden de llegada: el primero es el más antiguo :D
  const strikes = new Set<Sounding>();
  const voices = new Set<VoiceSlot>();
  let context: AudioContext | undefined;
  let chain: MasterChain | undefined;
  let muted = options.muted ?? false;
  let disposed = false;

  const oldest = <T>(set: Set<T>): T => set.values().next().value as T;

  const stopVoice = (slot: VoiceSlot): void => {
    if (!voices.delete(slot)) return;
    slot.live?.release();
  };

  const wake = (slot: VoiceSlot): void => {
    if (context && chain && !slot.live) slot.live = playVoice(context, chain.input, slot);
  };

  return {
    async resume() {
      if (disposed) return false;
      // Sin gesto previo ni se crea el contexto :o
      if (globalThis.navigator?.userActivation?.hasBeenActive === false) return false;
      if (!context) {
        context = new AudioContext();
        chain = createMasterChain(context, {
          muted,
          ...(options.ceiling === undefined ? {} : { ceiling: options.ceiling }),
        });
      }
      if (context.state !== 'running') await context.resume();
      // Mientras esperábamos pudieron llamar a dispose : )
      if (disposed) return false;
      voices.forEach(wake);
      return context.state === 'running';
    },

    strike(strike) {
      // Suspendido el reloj no avanza y los golpes se amontonarían :o
      if (!context || !chain || context.state !== 'running' || muted) return;
      if (sanitizeStrike(strike).velocity === 0) return;
      while (strikes.size >= maxStrikes) {
        const first = oldest(strikes);
        strikes.delete(first);
        first.release();
      }
      const sounding: Sounding = playStrike(context, chain.input, strike, context.currentTime, () =>
        strikes.delete(sounding),
      );
      strikes.add(sounding);
    },

    voice({ frequency, level }) {
      const slot: VoiceSlot = { frequency, level };
      if (!disposed) {
        while (voices.size >= maxVoices) stopVoice(oldest(voices));
        voices.add(slot);
        wake(slot);
      }
      return {
        set(nextFrequency, nextLevel) {
          if (!voices.has(slot)) return;
          slot.frequency = nextFrequency;
          slot.level = nextLevel;
          slot.live?.set(nextFrequency, nextLevel);
        },
        stop: () => stopVoice(slot),
      };
    },

    get muted() {
      return muted;
    },

    setMuted(next) {
      muted = next;
      chain?.setMuted(next);
    },

    get activeCount() {
      return strikes.size + voices.size;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      strikes.forEach((strike) => strike.release());
      voices.forEach(stopVoice);
      strikes.clear();
      chain?.disconnect();
      void context?.close();
      context = undefined;
      chain = undefined;
    },
  };
}
