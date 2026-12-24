/**
 * Placa vibrante de Chladni :D
 *
 * La arena huye de donde la placa se mueve y se queda donde está quieta:
 * por eso dibuja las líneas nodales : )
 *
 * Aproximación honesta: usamos modos de coseno con f ∝ m² + n². Reproducen bien
 * la simetría y el orden de las figuras, pero no las frecuencias exactas de una
 * placa de borde libre, que no tiene solución cerrada :C
 */
import type { Rng } from '@placa/core';

const MODES = 9;

export interface PlateSettings {
  /** Frecuencia de excitación (Hz). */
  frequency: number;
  /** Frecuencia base: sube con el grosor de la placa. */
  baseFrequency: number;
  /** Punto donde empuja el altavoz, 0..1 en cada eje. */
  driverX: number;
  driverY: number;
  /** Ancho relativo de cada resonancia. */
  damping: number;
}

export class ChladniPlate {
  /** Amplitud normalizada (-1..1) en una malla de size × size. */
  readonly field: Float32Array;
  /** Modo que más responde ahora mismo. */
  dominant: [number, number] = [0, 0];

  constructor(readonly size = 81) {
    this.field = new Float32Array(size * size);
  }

  /** Suma la respuesta resonante de todos los modos. */
  solve(s: PlateSettings): void {
    const n = this.size;
    this.field.fill(0);
    let strongest = 0;
    const cosines = Array.from({ length: MODES }, (_, m) =>
      Float32Array.from({ length: n }, (_, i) => Math.cos((m * Math.PI * i) / (n - 1))),
    );
    for (let a = 0; a < MODES; a++) {
      for (let b = 0; b < MODES; b++) {
        if (a + b < 2) continue; // mover la placa entera no cuenta como figura
        const resonance = s.baseFrequency * (a * a + b * b);
        const coupling = Math.cos(a * Math.PI * s.driverX) * Math.cos(b * Math.PI * s.driverY);
        const detune =
          (s.frequency * s.frequency - resonance * resonance) / (resonance * resonance);
        const gain = (coupling * detune) / (detune * detune + s.damping * s.damping);
        // En resonancia exacta la fase gira 90°; guardamos la magnitud para no perder el modo :o
        const peak = (coupling * s.damping) / (detune * detune + s.damping * s.damping);
        const weight =
          Math.sign(gain || 1) *
          Math.sign(coupling || 1) *
          Math.hypot(gain, peak) *
          Math.sign(coupling || 1);
        if (Math.abs(weight) > strongest) {
          strongest = Math.abs(weight);
          this.dominant = [a, b];
        }
        for (let j = 0; j < n; j++) {
          const cy = cosines[b][j] * weight;
          for (let i = 0; i < n; i++) this.field[j * n + i] += cosines[a][i] * cy;
        }
      }
    }
    let max = 1e-9;
    for (const v of this.field) max = Math.max(max, Math.abs(v));
    for (let i = 0; i < this.field.length; i++) this.field[i] /= max;
  }

  /** Amplitud interpolada en (u, v) de 0 a 1. */
  sample(u: number, v: number): number {
    const n = this.size;
    const x = Math.min(Math.max(u, 0), 1) * (n - 1);
    const y = Math.min(Math.max(v, 0), 1) * (n - 1);
    const i = Math.min(Math.floor(x), n - 2);
    const j = Math.min(Math.floor(y), n - 2);
    const fx = x - i;
    const fy = y - j;
    const k = j * n + i;
    const f = this.field;
    return (
      (f[k] * (1 - fx) + f[k + 1] * fx) * (1 - fy) + (f[k + n] * (1 - fx) + f[k + n + 1] * fx) * fy
    );
  }
}

/** Granos de arena: brincan al azar, más lejos donde la placa vibra más :o */
export class Sand {
  readonly u: Float32Array;
  readonly v: Float32Array;

  constructor(
    readonly count: number,
    private readonly rng: Rng,
  ) {
    this.u = new Float32Array(count);
    this.v = new Float32Array(count);
    this.scatter();
  }

  scatter(): void {
    for (let i = 0; i < this.count; i++) {
      this.u[i] = this.rng();
      this.v[i] = this.rng();
    }
  }

  step(plate: ChladniPlate, drive: number): void {
    for (let i = 0; i < this.count; i++) {
      const a = Math.abs(plate.sample(this.u[i], this.v[i]));
      const hop = drive * (a + 0.004) * 0.05;
      let u = this.u[i] + (this.rng() - 0.5) * hop;
      let v = this.v[i] + (this.rng() - 0.5) * hop;
      // Rebote en el borde para no perder granos por la casa :C
      if (u < 0) u = -u;
      else if (u > 1) u = 2 - u;
      if (v < 0) v = -v;
      else if (v > 1) v = 2 - v;
      this.u[i] = u;
      this.v[i] = v;
    }
  }

  /** Amplitud media bajo los granos: baja cuando la figura ya se formó. */
  meanAmplitude(plate: ChladniPlate): number {
    let sum = 0;
    for (let i = 0; i < this.count; i++) sum += Math.abs(plate.sample(this.u[i], this.v[i]));
    return sum / this.count;
  }
}
