/** Sonido sintetizado, sin archivos ni laboratorios :D */
export {
  createSoundEngine,
  type SoundEngine,
  type SoundEngineOptions,
  type Voice,
} from './engine.js';
export {
  ceilingCurve,
  clampCeiling,
  createMasterChain,
  DEFAULT_CEILING,
  softClip,
  type MasterChain,
  type MasterChainOptions,
} from './limiter.js';
export { noteFrequency, SCALES, type ScaleName } from './scales.js';
export {
  clampFrequency,
  clampUnit,
  playStrike,
  playVoice,
  sanitizeStrike,
  type LiveVoice,
  type Sounding,
  type StrikeOptions,
  type VoiceOptions,
} from './synth.js';
