/**
 * Escalas en temperamento igual :D
 *
 * Un semitono multiplica la frecuencia por 2^(1/12). Los grados se cuentan
 * desde cero y siguen hacia arriba y hacia abajo cruzando octavas.
 */

/** Semitonos sobre la tónica dentro de una octava. */
export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  pentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
} as const satisfies Record<string, readonly number[]>;

export type ScaleName = keyof typeof SCALES;

/**
 * Frecuencia en Hz del grado `degree` de una escala sobre `rootHz` (Hz).
 * El grado se redondea al entero más cercano; se puede pasar una escala propia
 * como lista de semitonos.
 */
export function noteFrequency(
  scale: ScaleName | readonly number[],
  degree: number,
  rootHz: number,
): number {
  const steps: readonly number[] = typeof scale === 'string' ? SCALES[scale] : scale;
  if (steps.length === 0 || !Number.isFinite(degree) || !Number.isFinite(rootHz)) {
    throw new RangeError('La escala necesita notas, y el grado y la tónica ser números');
  }
  const index = Math.round(degree);
  const octave = Math.floor(index / steps.length);
  const semitone = steps[index - octave * steps.length];
  // La octava va aparte para que duplicar sea exacto : )
  return rootHz * 2 ** octave * 2 ** (semitone / 12);
}
