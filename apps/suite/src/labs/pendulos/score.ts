/**
 * La partitura: un disco que da una vuelta por ciclo y apunta el ángulo de todos :D
 *
 * Cada péndulo tiene su anillo; la tinta se aparta del anillo según su ángulo y cada cruce
 * deja un punto de tinte. Todo vive en anillos reservados al crear: apuntar no pide memoria.
 * Lo escrito se desvanece antes de que la pluma vuelva a pasar.
 */
import type { LabStage } from '../../lab.js';
import {
  BufferAttribute,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
} from 'three';
import { FILM_GLSL } from '@placa/render';
import { LAYOUT, MAX_PENDULUMS } from './rules.js';

/** Trazos por vuelta: unos 16 por oscilación del péndulo más rápido. */
const SAMPLES = 900;
const DOTS = 4096;
/** Vuelta de algo que todavía no se escribe. */
const NEVER = -10;

// El ángulo en el disco sale de cuánto hace que se escribió: la pluma está al frente (+z).
const COMMON_GLSL = /* glsl */ `
uniform float uPhase;
uniform vec2 uViewport;
varying float vFresh;
varying vec2 vCorner;

float angleOf(float written) { return 1.5708 + (uPhase - written) * 6.28318; }
float freshOf(float written) { return 1.0 - smoothstep(0.75, 0.96, uPhase - written); }
// Tamaño de un píxel de CSS a esa distancia, en unidades de la escena.
float pixelAt(vec4 view) { return -2.0 * view.z / (projectionMatrix[1][1] * uViewport.y); }
`;

const INK_VERTEX = /* glsl */ `
${COMMON_GLSL}
attribute vec4 stroke; // vuelta y radio del inicio, vuelta y radio del fin

void main() {
  vec2 end = position.x < 0.5 ? stroke.xy : stroke.zw;
  float angle = angleOf(end.x);
  vec3 out_ = vec3(cos(angle), 0.0, sin(angle));
  vec4 view = modelViewMatrix * vec4(out_ * end.y, 1.0);
  float half_ = max(0.006, 0.75 * pixelAt(view));
  view = modelViewMatrix * vec4(out_ * (end.y + position.y * half_), 1.0);
  vFresh = freshOf(stroke.x);
  vCorner = vec2(position.y, 0.0);
  gl_Position = projectionMatrix * view;
  if (stroke.x < 0.0 || vFresh <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const DOT_VERTEX = /* glsl */ `
${COMMON_GLSL}
attribute vec2 mark; // vuelta y radio

void main() {
  float angle = angleOf(mark.x);
  vec4 view = modelViewMatrix * vec4(mark.y * cos(angle), 0.0, mark.y * sin(angle), 1.0);
  view.xy += position.xy * max(0.022, 1.7 * pixelAt(view));
  vFresh = freshOf(mark.x);
  vCorner = position.xy;
  gl_Position = projectionMatrix * view;
  if (mark.x < 0.0 || vFresh <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
${FILM_GLSL}
uniform float uLight;
uniform float uDyeAmount;
varying float vFresh;
varying vec2 vCorner;

void main() {
  float profile = max(0.0, 1.0 - dot(vCorner, vCorner) * 0.8);
  gl_FragColor = expose(uLight * profile * (0.35 + 0.65 * vFresh) * min(1.0, 3.0 * vFresh), uDyeAmount);
}
`;

/** Un cuadrito repetido tantas veces como valores haya en `data`. */
class Ring extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  readonly data: Float32Array;
  private readonly values: InstancedBufferAttribute;

  constructor(
    stage: LabStage,
    name: string,
    size: number,
    capacity: number,
    corners: readonly number[],
    vertexShader: string,
    light: number,
    dye: number,
  ) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader: FRAGMENT,
      side: DoubleSide, // la cinta está acostada y puede quedar de espaldas : )
      uniforms: {
        ...stage.film.uniforms,
        uPhase: { value: 0 },
        uViewport: { value: new Vector2(1, 1) },
        uLight: { value: light },
        uDyeAmount: { value: dye },
      },
    });
    stage.film.adopt(material);
    super(geometry, material);
    this.data = new Float32Array(capacity * size).fill(NEVER);
    this.values = new InstancedBufferAttribute(this.data, size);
    this.values.setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, this.values);
    geometry.instanceCount = capacity;
    this.frustumCulled = false; // todo se coloca en el sombreador
  }

  /** Marca para subir a la tarjeta los valores `from` … `from + count`. */
  touch(from: number, count: number): void {
    this.values.addUpdateRange(from, count);
    this.values.needsUpdate = true;
  }

  erase(): void {
    this.data.fill(NEVER);
    this.values.clearUpdateRanges();
    this.touch(0, this.data.length);
  }

  /** Tras muchas escrituras sin dibujar, se sube todo de una vez. */
  settle(): void {
    this.values.clearUpdateRanges();
    this.values.needsUpdate = true;
  }

  override onBeforeRender(renderer: WebGLRenderer): void {
    renderer.getSize(this.material.uniforms['uViewport'].value as Vector2);
  }

  release(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}

export class Score {
  private readonly ink: Ring;
  private readonly dots: Ring;
  /** Radio del último trazo de cada anillo. */
  private readonly last = new Float32Array(MAX_PENDULUMS);
  private count = 1;
  private sample = -1;
  private written = 0;
  private dot = 0;

  constructor(stage: LabStage) {
    const ribbon = [0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0];
    const square = [-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0];
    this.ink = new Ring(stage, 'stroke', 4, SAMPLES * MAX_PENDULUMS, ribbon, INK_VERTEX, 0.3, 0);
    this.dots = new Ring(stage, 'mark', 2, DOTS, square, DOT_VERTEX, 0.85, 1);
    for (const mesh of this.meshes) mesh.position.y = LAYOUT.disc;
  }

  get meshes(): readonly Ring[] {
    return [this.ink, this.dots];
  }

  /** Borra todo y reparte `count` anillos. */
  reset(count: number): void {
    this.count = count;
    this.sample = -1;
    this.written = 0;
    this.dot = 0;
    this.ink.geometry.instanceCount = SAMPLES * count;
    this.ink.erase();
    this.dots.erase();
  }

  /** Radio del anillo `i` cuando marca `offset`, de −1 a 1 (el ángulo sobre el de soltada). */
  private radius(i: number, offset: number): number {
    const space = (LAYOUT.outer - LAYOUT.inner) / this.count;
    const swing = Math.max(-1, Math.min(1, offset));
    return LAYOUT.outer - (i + 0.5) * space + 0.48 * space * swing;
  }

  /** Apunta los ángulos si ya toca otro trazo. `phase` en vueltas, `swing` en rad. */
  write(phase: number, angle: Float64Array, swing: number): void {
    const sample = Math.floor(phase * SAMPLES);
    if (sample === this.sample) return;
    const first = this.sample < 0;
    this.sample = sample;
    const { count, last } = this;
    const at = (this.written % SAMPLES) * count * 4;
    for (let i = 0; i < count; i++) {
      const radius = this.radius(i, angle[i] / swing);
      if (!first) {
        const out = at + i * 4;
        this.ink.data[out] = this.lastPhase;
        this.ink.data[out + 1] = last[i];
        this.ink.data[out + 2] = phase;
        this.ink.data[out + 3] = radius;
      }
      last[i] = radius;
    }
    this.lastPhase = phase;
    if (first) return;
    this.written += 1;
    this.ink.touch(at, count * 4);
  }

  private lastPhase = 0;

  /** Un punto de tinte donde el péndulo `i` cruzó el umbral. */
  mark(phase: number, i: number, offset: number): void {
    const at = (this.dot++ % DOTS) * 2;
    this.dots.data[at] = phase;
    this.dots.data[at + 1] = this.radius(i, offset);
    this.dots.touch(at, 2);
  }

  /** Gira el disco: una vuelta por ciclo. */
  turn(phase: number): void {
    for (const mesh of this.meshes) mesh.material.uniforms['uPhase'].value = phase;
  }

  settle(): void {
    for (const mesh of this.meshes) mesh.settle();
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.release();
  }
}
