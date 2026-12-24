/** Escalas contra el temperamento igual y el techo del limitador : ) */
import { describe, expect, it } from 'vitest';
import {
  ceilingCurve,
  clampFrequency,
  createSoundEngine,
  DEFAULT_CEILING,
  noteFrequency,
  sanitizeStrike,
  SCALES,
  softClip,
} from '@placa/sound';

describe('escalas', () => {
  it('da las frecuencias de la tabla con la4 = 440 Hz', () => {
    // Do mayor desde do4, valores publicados a centésimas de Hz
    const c4 = 440 * 2 ** (-9 / 12);
    const table = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25];
    table.forEach((hz, degree) => expect(noteFrequency('major', degree, c4)).toBeCloseTo(hz, 2));
  });

  it('duplica exacto cada octava, hacia arriba y hacia abajo', () => {
    for (const name of Object.keys(SCALES) as (keyof typeof SCALES)[]) {
      const size = SCALES[name].length;
      expect(noteFrequency(name, size, 220)).toBe(440);
      expect(noteFrequency(name, -size, 220)).toBe(110);
      expect(noteFrequency(name, 1 + size, 220)).toBe(2 * noteFrequency(name, 1, 220));
    }
  });

  it('separa los semitonos por la raíz doceava de dos', () => {
    for (let i = 0; i < 24; i++) {
      const ratio = noteFrequency('chromatic', i + 1, 100) / noteFrequency('chromatic', i, 100);
      expect(ratio).toBeCloseTo(2 ** (1 / 12), 12);
    }
  });

  it('cuenta grados negativos y escalas propias', () => {
    expect(noteFrequency('pentatonic', -1, 440)).toBeCloseTo(440 * 2 ** (-3 / 12), 12);
    expect(noteFrequency([0, 7], 3, 100)).toBeCloseTo(100 * 2 * 2 ** (7 / 12), 12);
    expect(() => noteFrequency([], 0, 440)).toThrow(RangeError);
    expect(() => noteFrequency('major', Number.NaN, 440)).toThrow(RangeError);
  });
});

describe('techo del limitador', () => {
  it('es una curva acotada, monótona e impar', () => {
    const curve = ceilingCurve();
    for (let i = 0; i < curve.length; i++) {
      expect(Math.abs(curve[i])).toBeLessThan(DEFAULT_CEILING);
      expect(curve[i]).toBeCloseTo(-curve[curve.length - 1 - i], 6);
      if (i > 0) expect(curve[i]).toBeGreaterThan(curve[i - 1]);
    }
  });

  it('no pasa del techo con entradas enormes y no toca las pequeñas', () => {
    expect(softClip(1e9, 0.5)).toBeLessThanOrEqual(0.5);
    expect(softClip(-1e9, 0.5)).toBeGreaterThanOrEqual(-0.5);
    expect(softClip(0.3)).toBe(0.3);
    expect(Math.max(...ceilingCurve(7))).toBeLessThan(1);
  });
});

describe('golpes y motor', () => {
  it('recorta velocidades y demás valores fuera de rango', () => {
    expect(sanitizeStrike({ frequency: 440, velocity: 7 }).velocity).toBe(1);
    expect(sanitizeStrike({ frequency: 440, velocity: -1 }).velocity).toBe(0);
    expect(sanitizeStrike({ frequency: 440, velocity: Number.NaN }).velocity).toBe(0);
    const wild = sanitizeStrike({ frequency: 1e9, velocity: 1, decay: 1e9, brightness: 3 });
    expect(wild).toMatchObject({ frequency: 20000, decay: 8, brightness: 1 });
    expect(clampFrequency(0)).toBe(20);
    expect(clampFrequency(20000, 8000)).toBe(3600);
  });

  it('antes de despertar no suena ni crea nada, y respeta el tope de voces', () => {
    const engine = createSoundEngine({ maxVoices: 2 });
    engine.strike({ frequency: 440, velocity: 1 });
    expect(engine.activeCount).toBe(0);
    const voices = [1, 2, 3].map((i) => engine.voice({ frequency: 100 * i, level: 1 }));
    expect(engine.activeCount).toBe(2);
    voices.forEach((v) => v.stop());
    expect(engine.activeCount).toBe(0);
    engine.setMuted(true);
    expect(engine.muted).toBe(true);
    engine.dispose();
  });
});
