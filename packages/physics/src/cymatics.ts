/**
 * Cimática: una placa que vibra y la arena que la dibuja :D
 *
 * Junta `ChladniPlate` y `Sand` con mandos en unidades reales. La placa es de acero,
 * cuadrada, de 24 cm de lado; con ese material y ese tamaño, su frecuencia base crece en
 * proporción al grosor.
 *
 * Aproximaciones :C
 * - La frecuencia base es la de una placa delgada apoyada en las orillas (Kirchhoff-Love);
 *   los modos son de coseno. Las figuras tienen la simetría correcta; los hercios, no.
 * - `force` es la aceleración del punto que más vibra. No depende de la frecuencia ni de
 *   lo bien que empuje el altavoz ahí: en una placa real un mal apoyo casi no la mueve.
 * - Un grano despega donde la aceleración pasa de 1 g. Los vuelos duran lo mismo y su largo
 *   crece con lo que sobra.
 */
import type { Rng, Simulation } from '@placa/core';
import { ChladniPlate, REST, Sand } from './plate.js';

/** Paso para el que está pensada la arena, en segundos. */
export const SAND_STEP = 1 / 120;
/** Lado de la placa, en centímetros. */
export const PLATE_SIDE = 24;
/** Aceleración con la que los vuelos son más largos, en g. A 1 g empiezan a despegar. */
export const FULL_FORCE = 1 / REST;
/** Al cambiar cuántos granos hay, a qué distancia cae cada uno de su molde, en lados de placa. */
export const CROWDING = 0.008;
/** Ancho relativo de cada resonancia. */
const DAMPING = 0.04;

/**
 * Frecuencia base (Hz) de una placa de acero de `thickness` mm: f = π/(2L²)·√(D/ρh).
 * Con E = 200 GPa, ρ = 7850 kg/m³ y ν = 0.3 son unos 42 Hz por milímetro.
 */
export function baseFrequency(thickness: number): number {
  const speed = Math.sqrt(200e9 / (12 * 7850 * (1 - 0.3 ** 2))); // m/s
  return (Math.PI / (2 * (PLATE_SIDE / 100) ** 2)) * speed * (thickness / 1000);
}

export interface CymaticsSettings {
  /** Frecuencia del altavoz, en Hz. */
  frequency: number;
  /** Aceleración máxima de la placa, en g. */
  force: number;
  /** Grosor de la placa, en mm. */
  thickness: number;
  /** Dónde empuja el altavoz, en cm desde el centro: de -12 a 12. */
  driverX: number;
  driverY: number;
}

/** 0 con la arena repartida al azar; 1 si toda está donde la placa no se mueve. */
export const sandOrder = (underSand: number, wholePlate: number): number =>
  Math.min(1, Math.max(0, 1 - underSand / wholePlate));

export class Cymatics implements Simulation {
  readonly plate = new ChladniPlate();
  readonly settings: CymaticsSettings;
  sand: Sand;
  private readonly rng: Rng;

  constructor(settings: CymaticsSettings, count: number, rng: Rng) {
    this.settings = { ...settings };
    this.rng = rng;
    this.sand = new Sand(count, rng);
    this.solve();
  }

  /** Cambia los mandos y vuelve a calcular la vibración. */
  set(settings: Partial<CymaticsSettings>): void {
    Object.assign(this.settings, settings);
    this.solve();
  }

  /** La fuerza de 0 a 1, como la pide la arena. */
  get drive(): number {
    return this.settings.force / FULL_FORCE;
  }

  /** Cambia cuántos granos hay sin perder la figura: cada uno cae junto a otro que ya estaba. */
  resize(count: number): void {
    const { u, v, count: before, clock } = this.sand;
    this.sand = new Sand(count, this.rng);
    this.sand.clock = clock;
    if (before === 0) return;
    const near = (at: number): number =>
      Math.min(1, Math.max(0, at + (this.rng() - 0.5) * CROWDING));
    for (let i = 0; i < count; i++) {
      this.sand.u[i] = near(u[i % before]);
      this.sand.v[i] = near(v[i % before]);
    }
    this.sand.fromU.set(this.sand.u);
    this.sand.fromV.set(this.sand.v);
  }

  step(dt: number): void {
    // Azar: el alcance va con la raíz del paso, y así la arena se reparte igual de rápido : )
    this.sand.step(this.plate, this.drive, Math.sqrt(dt / SAND_STEP));
  }

  measure(): Record<string, number> {
    const amplitude = this.sand.meanAmplitude(this.plate);
    const [modeX, modeY] = this.plate.dominant;
    return { order: sandOrder(amplitude, this.plate.meanAmplitude()), amplitude, modeX, modeY };
  }

  private solve(): void {
    const { frequency, thickness, driverX, driverY } = this.settings;
    this.plate.solve({
      frequency,
      baseFrequency: baseFrequency(thickness),
      driverX: driverX / PLATE_SIDE + 0.5,
      driverY: driverY / PLATE_SIDE + 0.5,
      damping: DAMPING,
    });
  }
}
