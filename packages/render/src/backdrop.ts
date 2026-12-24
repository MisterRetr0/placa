/**
 * El fondo: una malla de cuadros alternados con relieve.
 *
 * `SpringGrid` calcula las alturas; aquí se vuelven imagen. Cada nodo se corre según la
 * pendiente, como al mirar a través de una gota: un bulto agranda sus cuadros y un hoyo
 * los aprieta. Encima, una luz desde arriba a la izquierda :D
 *
 * Aproximación: es una lente de primer orden, no una superficie en 3D. Vale con
 * pendientes suaves; un bulto muy alto y angosto encimaría los cuadros :C
 */
import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  Vector2,
} from 'three';
import { FixedStepper } from '@placa/core';
import { FILM_GLSL, type Film } from './film.js';
import { SpringGrid } from './spring-grid.js';

/** Dos nodos por cuadro: los bordes de los cuadros se curvan en vez de quebrarse. */
const NODES_PER_SQUARE = 2;
/** Cuadros fuera de la pantalla, para que no se vea el borde fijo. */
const MARGIN = 2;
/** Lado normal de un cuadro, en píxeles de CSS. */
const SQUARE = 34;
/** Tope de nodos en pantalla: en un monitor enorme crecen los cuadros, no el cálculo. */
const MAX_NODES = 6000;

/** Cuadros que se corre un punto por unidad de pendiente. */
const LENS = 1.5;
/** Hondura máxima sobre radio², en cuadros: el pliegue llega a 1 / (2 · LENS). */
const MAX_SAG = 0.75 / (2 * LENS);

export interface GridLayout {
  /** Lado de un cuadro, en píxeles de CSS. */
  readonly square: number;
  /** Nodos, borde incluido. */
  readonly cols: number;
  readonly rows: number;
}

/** Reparte los cuadros alrededor del centro de la pantalla. */
export function gridLayout(width: number, height: number): GridLayout {
  const square = Math.max(SQUARE, NODES_PER_SQUARE * Math.sqrt((width * height) / MAX_NODES));
  const nodes = (size: number) =>
    NODES_PER_SQUARE * 2 * (Math.ceil(size / square / 2) + MARGIN) + 1;
  return { square, cols: nodes(width), rows: nodes(height) };
}

const VERTEX = /* glsl */ `
attribute vec3 relief; // pendiente hacia la derecha, pendiente hacia abajo, altura
uniform vec2 uSquares; // tamaño de la pantalla, en cuadros
varying vec2 vSquare;
varying float vSlope;
varying float vHeight;

void main() {
  vSquare = position.xy;
  vHeight = relief.z;
  vSlope = dot(relief.xy, vec2(0.7071)); // positiva de cara a la luz, arriba a la izquierda
  vec2 moved = position.xy - ${LENS.toFixed(2)} * relief.xy;
  gl_Position = vec4(moved * vec2(2.0, -2.0) / uSquares, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
${FILM_GLSL}
uniform vec2 uSquares;
varying vec2 vSquare;
varying float vSlope;
varying float vHeight;

void main() {
  // Tablero con filtro exacto por píxel, sin dientes de sierra : )
  vec2 w = fwidth(vSquare);
  vec2 edge = 2.0 * (abs(fract((vSquare - 0.5 * w) * 0.5) - 0.5)
                   - abs(fract((vSquare + 0.5 * w) * 0.5) - 0.5)) / w;
  float checker = 0.5 * edge.x * edge.y;

  // El negatoscopio alumbra un poco más al centro.
  vec2 centered = vSquare / uSquares;
  float lamp = 0.5 - 1.6 * dot(centered, centered);

  // Una ola lejana se nota y un bulto cercano no se quema: la curva se satura suave.
  float relief = vSlope * 2.4 + vHeight * 0.3;
  relief = relief / (1.0 + 1.6 * abs(relief));

  float tone = uEmissive
    ? 0.036 * checker + 0.022 * lamp + 0.15 * relief + 0.014 * filmGrain()
    : -0.036 * checker + 0.022 * lamp + 0.16 * relief + 0.020 * filmGrain();
  gl_FragColor = vec4(uBackground + tone * (uEmissive ? uBody : uBackground), 1.0);
}
`;

export class Backdrop extends Mesh<BufferGeometry, ShaderMaterial> {
  private width = 1;
  private height = 1;
  private layout: GridLayout | undefined;
  private grid = new SpringGrid(3, 3);
  private relief = new BufferAttribute(new Float32Array(0), 3);
  private readonly stepper = new FixedStepper(1 / 240, 24);
  private readonly stepGrid = (dt: number): void => this.grid.step(dt);
  private frozen = false;

  constructor(film: Film) {
    super(
      new BufferGeometry(),
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        depthTest: false,
        depthWrite: false,
        uniforms: { ...film.uniforms, uSquares: { value: new Vector2(1, 1) } },
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = -1000; // siempre detrás de todo
  }

  /** Alturas de la malla en cuadros, para medir o depurar. */
  get heights(): Float64Array {
    return this.grid.heights;
  }

  /** Quieta y plana, para quien pide menos movimiento. */
  get still(): boolean {
    return this.frozen;
  }
  set still(value: boolean) {
    this.frozen = value;
    if (!value) return;
    this.grid.heights.fill(0);
    this.grid.velocities.fill(0);
    this.upload();
  }

  /** Tamaño de la pantalla en píxeles de CSS. */
  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    const next = gridLayout(width, height);
    const last = this.layout;
    this.layout = next;
    (this.material.uniforms['uSquares'].value as Vector2)
      .set(width, height)
      .divideScalar(next.square);
    if (last && last.cols === next.cols && last.rows === next.rows) return;

    const old = this.grid;
    // La onda recorre unos 19 cuadros por segundo y se apaga a la mitad cada 0.5 s.
    this.grid = new SpringGrid(next.cols, next.rows, { stiffness: 1450, anchor: 25, damping: 2.8 });
    copyCentered(old, this.grid);
    this.build(next);
    this.upload();
  }

  clearForces(): void {
    this.grid.clearForces();
  }

  /**
   * Empuja la malla en un punto de la pantalla (píxeles de CSS desde arriba a la izquierda).
   *
   * @param depth Profundidad en cuadros: positiva hunde, negativa abomba.
   * @param radius Radio en píxeles de CSS.
   */
  push(x: number, y: number, depth: number, radius: number): void {
    if (!this.layout || this.frozen) return;
    const { square, cols, rows } = this.layout;
    const scale = NODES_PER_SQUARE / square;
    const reach = Math.max(1.5, radius * scale);
    // Un hoyo más hondo que esto pliega la lente y encima los cuadros :o
    const deepest = MAX_SAG * (reach / NODES_PER_SQUARE) ** 2;
    this.grid.push(
      (cols - 1) / 2 + (x - this.width / 2) * scale,
      (rows - 1) / 2 + (y - this.height / 2) * scale,
      Math.min(depth, deepest),
      reach,
    );
  }

  update(dt: number): void {
    if (this.frozen) return;
    this.stepper.advance(dt, this.stepGrid);
    this.upload();
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
    super.dispose();
  }

  private build({ cols, rows }: GridLayout): void {
    const position = new Float32Array(cols * rows * 3);
    for (let j = 0, at = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++, at += 3) {
        position[at] = (i - (cols - 1) / 2) / NODES_PER_SQUARE;
        position[at + 1] = (j - (rows - 1) / 2) / NODES_PER_SQUARE;
      }
    }
    const index: number[] = [];
    for (let j = 0; j < rows - 1; j++) {
      for (let n = j * cols; n < (j + 1) * cols - 1; n++) {
        // Con y hacia abajo, este orden deja las caras de frente.
        index.push(n, n + cols, n + 1, n + 1, n + cols, n + cols + 1);
      }
    }
    this.geometry.dispose();
    this.geometry = new BufferGeometry();
    this.relief = new BufferAttribute(new Float32Array(cols * rows * 3), 3);
    this.relief.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', new BufferAttribute(position, 3));
    this.geometry.setAttribute('relief', this.relief);
    this.geometry.setIndex(index);
  }

  /** Pendientes por diferencias centradas; con dos nodos por cuadro salen en cuadros/cuadro. */
  private upload(): void {
    const { cols, rows, heights: z } = this.grid;
    const out = this.relief.array as Float32Array;
    if (out.length === 0) return;
    for (let j = 1; j < rows - 1; j++) {
      for (let n = j * cols + 1; n < (j + 1) * cols - 1; n++) {
        out[n * 3] = z[n + 1] - z[n - 1];
        out[n * 3 + 1] = z[n + cols] - z[n - cols];
        out[n * 3 + 2] = z[n];
      }
    }
    this.relief.needsUpdate = true;
  }
}

/** Al cambiar de tamaño, la ola sigue donde iba : ) */
function copyCentered(from: SpringGrid, to: SpringGrid): void {
  const dx = (to.cols - from.cols) / 2;
  const dy = (to.rows - from.rows) / 2;
  for (let j = Math.max(1, dy + 1); j < Math.min(to.rows, from.rows + dy) - 1; j++) {
    for (let i = Math.max(1, dx + 1); i < Math.min(to.cols, from.cols + dx) - 1; i++) {
      const source = (j - dy) * from.cols + (i - dx);
      to.heights[j * to.cols + i] = from.heights[source];
      to.velocities[j * to.cols + i] = from.velocities[source];
    }
  }
}
