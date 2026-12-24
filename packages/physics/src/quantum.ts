/**
 * Ecuación de Schrödinger en 2D :o
 *
 *   i ∂ψ/∂t = -½ ∇²ψ + V ψ        (unidades con ħ = m = 1)
 *
 * ψ es una onda con dos partes, real e imaginaria. |ψ|² dice dónde es probable
 * encontrar la partícula. Eso es todo lo que hace falta para empezar : )
 *
 * Método de Visscher: la parte real y la imaginaria avanzan alternadas, como
 * dos personas subiendo una escalera. Es explícito, barato y conserva la
 * probabilidad mientras dt < 2 / (4 + Vmax).
 */
import { poisson, type Rng } from '@placa/core';

export type Scene = 'double' | 'single' | 'tunnel' | 'crystal' | 'free';

export interface Hit {
  y: number;
}

export interface LaunchSettings {
  scene: Scene;
  /** Momento de la partícula (radianes por celda). */
  momentum: number;
  /** Altura de la barrera, en múltiplos de la energía de la partícula. */
  barrier: number;
  /** Separación entre rendijas (celdas). */
  separation: number;
  /** ¿Hay un detector espiando por cuál rendija pasa? */
  observed: boolean;
}

const EDGE = 14; // esponja que absorbe la onda para que no rebote en la orilla
const WIDTH_X = 9;
const WIDTH_Y = 13;

export class QuantumField {
  readonly re: Float32Array;
  readonly im: Float32Array;
  readonly potential: Float32Array;
  readonly wallColumn: number;
  readonly detectorColumn: number;
  time = 0;
  /** Probabilidad ya entregada al detector en este disparo. */
  arrived = 0;
  private readonly sponge: Float32Array;

  constructor(
    readonly nx = 180,
    readonly ny = 110,
    readonly dt = 0.2,
  ) {
    const n = nx * ny;
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
    this.potential = new Float32Array(n);
    this.sponge = new Float32Array(n).fill(1);
    this.wallColumn = Math.round(nx * 0.42);
    this.detectorColumn = nx - EDGE - 4;
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const d = Math.min(x, y, nx - 1 - x, ny - 1 - y);
        if (d < EDGE) this.sponge[y * nx + x] = 1 - 0.06 * ((EDGE - d) / EDGE) ** 2;
      }
    }
  }

  /** Sin bordes absorbentes: solo para comprobar que la probabilidad se conserva. */
  disableSponge(): void {
    this.sponge.fill(1);
  }

  /** Prepara el escenario y lanza un paquete de ondas nuevo. */
  launch(s: LaunchSettings, rng: Rng): void {
    this.buildPotential(s, rng);
    this.time = 0;
    this.arrived = 0;
    const { nx, ny } = this;
    const x0 = nx * 0.2;
    const y0 = (ny - 1) / 2;
    let norm = 0;
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const k = y * nx + x;
        const envelope = Math.exp(
          -((x - x0) ** 2) / (4 * WIDTH_X ** 2) - (y - y0) ** 2 / (4 * WIDTH_Y ** 2),
        );
        this.re[k] = envelope * Math.cos(s.momentum * (x - x0));
        this.im[k] = envelope * Math.sin(s.momentum * (x - x0));
        norm += envelope * envelope;
      }
    }
    const f = 1 / Math.sqrt(norm);
    for (let k = 0; k < nx * ny; k++) {
      this.re[k] *= f;
      this.im[k] *= f;
    }
  }

  private buildPotential(s: LaunchSettings, rng: Rng): void {
    const { nx, ny, potential, wallColumn } = this;
    potential.fill(0);
    if (s.scene === 'free') return;
    const energy = (s.momentum * s.momentum) / 2;
    // El tope mantiene estable el integrador; más alto ya no cambia nada visible : )
    const height = Math.min(s.barrier * energy, 4.5);
    const middle = (ny - 1) / 2;

    if (s.scene === 'crystal') {
      // Una red de átomos: la onda se difracta como en cristalografía de rayos X :D
      for (let row = -3; row <= 3; row++) {
        for (let col = 0; col < 4; col++) {
          const cx = wallColumn + col * 12;
          const cy = middle + (row + (col % 2) / 2) * 13;
          for (let y = Math.max(0, Math.floor(cy) - 3); y <= Math.min(ny - 1, cy + 4); y++) {
            for (let x = Math.floor(cx) - 3; x <= cx + 4; x++) {
              if ((x - cx) ** 2 + (y - cy) ** 2 < 7) potential[y * nx + x] = height;
            }
          }
        }
      }
      return;
    }

    // Medir por cuál rendija pasó equivale a quedarse con una sola, al azar.
    // La interferencia se pierde aunque nadie toque la partícula :o
    const observedSlit = s.scene === 'double' && s.observed ? (rng() < 0.5 ? -1 : 1) : 0;
    const half = 3;
    for (let y = 0; y < ny; y++) {
      const offset = y - middle;
      let open = false;
      if (s.scene === 'single') open = Math.abs(offset) <= half;
      if (s.scene === 'double') {
        const upper = Math.abs(offset - s.separation / 2) <= half;
        const lower = Math.abs(offset + s.separation / 2) <= half;
        open = (upper && observedSlit >= 0) || (lower && observedSlit <= 0);
      }
      if (open) continue;
      for (let x = wallColumn; x < wallColumn + 3; x++) potential[y * nx + x] = height;
    }
  }

  step(): void {
    this.half(this.re, this.im, this.dt);
    this.half(this.im, this.re, -this.dt);
    const { re, im, sponge } = this;
    for (let k = 0; k < re.length; k++) {
      re[k] *= sponge[k];
      im[k] *= sponge[k];
    }
    this.time += this.dt;
  }

  /** target += dt · H · source  */
  private half(target: Float32Array, source: Float32Array, dt: number): void {
    const { nx, ny, potential } = this;
    for (let y = 1; y < ny - 1; y++) {
      const end = y * nx + nx - 1;
      for (let k = y * nx + 1; k < end; k++) {
        const laplacian =
          source[k - 1] + source[k + 1] + source[k - nx] + source[k + nx] - 4 * source[k];
        target[k] += dt * (potential[k] * source[k] - 0.5 * laplacian);
      }
    }
  }

  /** Probabilidad total que sigue en la caja. */
  norm(): number {
    let sum = 0;
    for (let k = 0; k < this.re.length; k++) sum += this.re[k] ** 2 + this.im[k] ** 2;
    return sum;
  }

  /** Probabilidad al otro lado del muro: con barrera alta, esto es el efecto túnel :o */
  transmitted(): number {
    let sum = this.arrived;
    for (let y = 0; y < this.ny; y++) {
      for (let x = this.wallColumn + 3; x < this.detectorColumn; x++) {
        const k = y * this.nx + x;
        sum += this.re[k] ** 2 + this.im[k] ** 2;
      }
    }
    return sum;
  }

  /**
   * La corriente de probabilidad que cruza la pantalla en este paso se vuelve
   * impactos puntuales. Llega como onda, se registra como punto :D
   */
  detect(particles: number, rng: Rng): Hit[] {
    const hits: Hit[] = [];
    const x = this.detectorColumn;
    for (let y = EDGE; y < this.ny - EDGE; y++) {
      const k = y * this.nx + x;
      const current =
        this.re[k] * (this.im[k + 1] - this.im[k]) - this.im[k] * (this.re[k + 1] - this.re[k]);
      const p = current * this.dt;
      if (p <= 0) continue;
      this.arrived += p;
      const n = poisson(rng, p * particles);
      for (let i = 0; i < n; i++) hits.push({ y: y + rng() - 0.5 });
    }
    return hits;
  }
}
