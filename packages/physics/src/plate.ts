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
  /** Cada modo a lo largo de un lado. No depende de los mandos: se calcula una vez. */
  private readonly cosines: readonly Float32Array[];

  constructor(readonly size = 81) {
    this.field = new Float32Array(size * size);
    this.cosines = Array.from({ length: MODES }, (_, m) =>
      Float32Array.from({ length: size }, (_, i) => Math.cos((m * Math.PI * i) / (size - 1))),
    );
  }

  /** Suma la respuesta resonante de todos los modos. */
  solve(s: PlateSettings): void {
    const { size: n, cosines } = this;
    this.field.fill(0);
    let strongest = 0;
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

  /** Amplitud media, sin signo, de toda la placa: la que verían granos repartidos al azar. */
  meanAmplitude(): number {
    const { size: n, field } = this;
    let sum = 0;
    for (let j = 0; j < n; j++) {
      // En la orilla cada punto de la malla representa media celda; en la esquina, un cuarto.
      const row = j === 0 || j === n - 1 ? 0.5 : 1;
      for (let i = 0; i < n; i++) {
        sum += Math.abs(field[j * n + i]) * row * (i === 0 || i === n - 1 ? 0.5 : 1);
      }
    }
    return sum / (n - 1) ** 2;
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

/** Pasos que dura un vuelo. Con pasos de 1/120 s es una décima de segundo. */
export const FLIGHT = 12;
/** Cuánto crece un vuelo con la vibración, en lados de placa por unidad de amplitud. */
export const REACH = 0.25;
/**
 * Lo que mide por eje el vuelo de un grano que apenas despega, en lados de placa. Una línea
 * nodal es más angosta que esto: así la arena cae adentro y la llena, no solo sus orillas.
 */
export const SHORTEST = 0.012;
/** El vuelo más largo por eje, en lados de placa y de punta a punta: el aire frena lo demás. */
export const LONGEST = 0.08;
/** Vibración que todavía no despega un grano, de 0 a 1: ahí gana la gravedad. */
export const REST = 1 / 50;

/**
 * Granos de arena: vuelan al azar, más lejos donde la placa vibra más :o
 *
 * Cada grano despega una vez cada `FLIGHT` pasos y va en línea recta hasta donde cae; no
 * todos a la vez, sino por turnos según su número. Donde la placa no alcanza a levantarlo
 * se queda quieto, y por eso la figura termina de asentarse.
 *
 * Aproximación: los granos no chocan ni se amontonan, y todos los vuelos duran lo mismo :C
 */
export class Sand {
  /** Dónde cae cada grano, 0..1 en cada eje. */
  readonly u: Float32Array;
  readonly v: Float32Array;
  /** De dónde despegó. Si es el mismo lugar, está en reposo. */
  readonly fromU: Float32Array;
  readonly fromV: Float32Array;
  /** Pasos dados. Dice a quién le toca despegar y por dónde va cada vuelo. */
  clock = 0;

  constructor(
    readonly count: number,
    private readonly rng: Rng,
  ) {
    this.u = new Float32Array(count);
    this.v = new Float32Array(count);
    this.fromU = new Float32Array(count);
    this.fromV = new Float32Array(count);
    this.scatter();
  }

  scatter(): void {
    for (let i = 0; i < this.count; i++) {
      this.u[i] = this.rng();
      this.v[i] = this.rng();
    }
    this.fromU.set(this.u);
    this.fromV.set(this.v);
  }

  /** Un paso. `drive` es la fuerza, de 0 a 1; `scale` multiplica el largo de los vuelos. */
  step(plate: ChladniPlate, drive: number, scale = 1): void {
    this.clock += 1;
    const first = (FLIGHT - (this.clock % FLIGHT)) % FLIGHT;
    for (let i = first; i < this.count; i += FLIGHT) {
      const from = this.u[i];
      const fromV = this.v[i];
      this.fromU[i] = from;
      this.fromV[i] = fromV;
      const lift = drive * Math.abs(plate.sample(from, fromV)) - REST;
      if (lift <= 0) continue;
      const hop = Math.min(LONGEST, SHORTEST + REACH * lift) * scale;
      let u = from + (this.rng() - 0.5) * hop;
      let v = fromV + (this.rng() - 0.5) * hop;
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
