/**
 * Cuadrícula deformable del fondo: masas unidas a sus vecinas y ancladas al reposo :D
 *
 * Cada nodo tiene una altura z y cumple
 *
 *   m·z'' = k·(suma de las 4 vecinas − 4z) − k0·z − c·z' + f     [N]
 *
 * con el borde fijo en z = 0. Avanza con Euler semi-implícito y paso fijo.
 *
 * Qué aproxima:
 * - Los nodos solo suben y bajan, y la fuerza es lineal. Vale para pendientes
 *   pequeñas: es una malla para mirar, no una tela real.
 * - El esquema es de primer orden. Sin amortiguamiento la energía no deriva, pero
 *   oscila hasta ω·dt/2 en cada modo: con los valores por defecto y dt = 1/240 s,
 *   1.4 % medido en un bulto de 3 celdas y 14 % como tope en las ondas más cortas.
 *   La frecuencia sale alta en (ω·dt)²/24, 0.35 % en el peor modo.
 * - Las ondas de pocas celdas viajan más lento que las largas y no igual en
 *   todas las direcciones: es propio de una red cuadrada.
 */
import type { Simulation } from '@placa/core';

export interface SpringGridOptions {
  /** Masa de cada nodo m, en kg. Por defecto 1. */
  mass?: number;
  /** Rigidez entre vecinas k, en N/m. La onda viaja a √(k/m) celdas/s. Por defecto 600. */
  stiffness?: number;
  /** Rigidez del ancla al reposo k0, en N/m. Por defecto 40. */
  anchor?: number;
  /** Amortiguamiento c, en N·s/m. La altura decae como exp(−c·t/2m). Por defecto 4. */
  damping?: number;
}

/**
 * Por debajo de esto (m o m/s) un nodo se da por quieto. Sin este corte, una malla en
 * reposo cae en números subnormales a los pocos minutos y cada paso se vuelve lentísimo :o
 */
const SILENCE = 1e-100;

export class SpringGrid implements Simulation {
  /** Altura de cada nodo en metros, fila a fila: `heights[y * cols + x]`. El borde vale 0. */
  readonly heights: Float64Array;
  /** Velocidad vertical de cada nodo en m/s, en el mismo orden. */
  readonly velocities: Float64Array;
  readonly mass: number;
  readonly stiffness: number;
  readonly anchor: number;
  readonly damping: number;
  /** Paso máximo estable, en segundos. */
  readonly maxDt: number;

  private readonly forces: Float64Array;
  // Perfil del empuje por columna y por fila, con un nodo extra a cada lado : )
  private readonly profileX: Float64Array;
  private readonly profileY: Float64Array;

  /** `cols` y `rows` cuentan nodos, borde incluido: 49×33 nodos son 48×32 celdas. */
  constructor(
    readonly cols: number,
    readonly rows: number,
    options: SpringGridOptions = {},
  ) {
    const { mass = 1, stiffness = 600, anchor = 40, damping = 4 } = options;
    if (!(Number.isInteger(cols) && Number.isInteger(rows) && cols >= 3 && rows >= 3)) {
      throw new RangeError(`La malla necesita al menos 3×3 nodos enteros, no ${cols}×${rows}`);
    }
    if (!(mass > 0 && stiffness >= 0 && anchor >= 0 && damping >= 0)) {
      throw new RangeError(
        'La masa debe ser positiva; rigidez, ancla y amortiguamiento, no negativos',
      );
    }
    this.mass = mass;
    this.stiffness = stiffness;
    this.anchor = anchor;
    this.damping = damping;

    // Estable si ω²dt² + 2(c/m)dt < 4 en el modo más rápido, que en esta red no pasa de 8k + k0.
    const rate = damping / mass;
    this.maxDt = 4 / (rate + Math.sqrt(rate * rate + (4 * (8 * stiffness + anchor)) / mass));

    this.heights = new Float64Array(cols * rows);
    this.velocities = new Float64Array(cols * rows);
    this.forces = new Float64Array(cols * rows);
    this.profileX = new Float64Array(cols + 2);
    this.profileY = new Float64Array(rows + 2);
  }

  /** Quita todos los empujes. Llámalo en cada cuadro antes de volver a ponerlos. */
  clearForces(): void {
    this.forces.fill(0);
  }

  /**
   * Suma un empuje que se mantiene hasta `clearForces()`.
   *
   * La fuerza es la que equilibra a los resortes en z = −depth·exp(−(r/radius)²),
   * así que `depth` es la profundidad real al asentarse, no una fuerza a tantear :D
   * Cerca del borde fijo queda menos hundida.
   *
   * @param x Columna del centro, en celdas desde el borde (0 a cols − 1); admite decimales.
   * @param y Fila del centro, en celdas (0 a rows − 1).
   * @param depth Profundidad en metros: positiva hunde (cuerpos), negativa abomba (cursor).
   * @param radius Radio en celdas. Por debajo de 1 la malla ya no lo resuelve bien.
   */
  push(x: number, y: number, depth: number, radius: number): void {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(depth) && radius > 0)) {
      throw new RangeError(`Empuje inválido: x ${x}, y ${y}, depth ${depth}, radius ${radius}`);
    }
    const { cols, rows, stiffness, anchor, forces, profileX, profileY } = this;
    for (let i = 0; i < profileX.length; i++)
      profileX[i] = Math.exp(-(((i - 1 - x) / radius) ** 2));
    for (let j = 0; j < profileY.length; j++)
      profileY[j] = Math.exp(-(((j - 1 - y) / radius) ** 2));
    for (let j = 1; j < rows - 1; j++) {
      const gy = profileY[j + 1];
      const sidesY = profileY[j] + profileY[j + 2];
      for (let i = 1; i < cols - 1; i++) {
        const gx = profileX[i + 1];
        const laplacian = (profileX[i] + profileX[i + 2]) * gy + gx * sidesY - 4 * gx * gy;
        forces[j * cols + i] -= depth * (anchor * gx * gy - stiffness * laplacian);
      }
    }
  }

  /** Avanza `dt` segundos. Falla si `dt` supera `maxDt`: más allá la malla explota :o */
  step(dt: number): void {
    if (!(dt >= 0 && dt <= this.maxDt)) {
      throw new RangeError(`Paso inestable: dt = ${dt} s, máximo ${this.maxDt.toPrecision(3)} s`);
    }
    const { cols, rows, heights: z, velocities: v, forces } = this;
    const { stiffness, anchor, damping } = this;
    const scale = dt / this.mass;
    for (let j = 1; j < rows - 1; j++) {
      for (let n = j * cols + 1; n < (j + 1) * cols - 1; n++) {
        const laplacian = z[n - 1] + z[n + 1] + z[n - cols] + z[n + cols] - 4 * z[n];
        v[n] += scale * (stiffness * laplacian - anchor * z[n] - damping * v[n] + forces[n]);
      }
    }
    // Las alturas van después y con la velocidad nueva: de ahí que la energía no derive : )
    for (let j = 1; j < rows - 1; j++) {
      for (let n = j * cols + 1; n < (j + 1) * cols - 1; n++) {
        if (Math.abs(v[n]) < SILENCE) v[n] = 0;
        z[n] += dt * v[n];
        if (Math.abs(z[n]) < SILENCE) z[n] = 0;
      }
    }
  }

  /** Energía cinética más elástica, en julios. No cuenta el trabajo de los empujes. */
  energy(): number {
    const { cols, rows, heights: z, velocities: v } = this;
    let kinetic = 0;
    let springs = 0;
    let anchors = 0;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const n = j * cols + i;
        kinetic += v[n] * v[n];
        anchors += z[n] * z[n];
        if (i < cols - 1) springs += (z[n + 1] - z[n]) ** 2;
        if (j < rows - 1) springs += (z[n + cols] - z[n]) ** 2;
      }
    }
    return 0.5 * (this.mass * kinetic + this.stiffness * springs + this.anchor * anchors);
  }

  /** `energy` en julios y `maxHeight`, la mayor altura sin signo, en metros. */
  measure(): Record<string, number> {
    let maxHeight = 0;
    for (const z of this.heights) maxHeight = Math.max(maxHeight, Math.abs(z));
    return { energy: this.energy(), maxHeight };
  }
}
