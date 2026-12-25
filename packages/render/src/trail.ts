/**
 * Estela: una cinta que mira a la cámara y se apaga con la edad.
 *
 * Los puntos viven en un anillo reservado al crearla. Cada cuadro escribe uno en su
 * lugar y sube el mismo arreglo, así que no crea memoria nueva :D
 *
 * El arreglo guarda x, y, z y el momento de cada punto. Cada tramo de la cinta lee
 * cuatro puntos seguidos (anterior, inicio, fin, siguiente), que es el mismo arreglo
 * mirado con cuatro desfases. Por eso lleva copias de los puntos vecinos en las puntas.
 */
import {
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector2,
  type Vector3,
  type WebGLRenderer,
} from 'three';
import { FILM_GLSL, type Film } from './film.js';

export interface TrailOptions {
  /** Cuánto tarda en apagarse, en segundos. Por defecto 3. */
  seconds?: number;
  /** Puntos guardados. Por defecto 48 por segundo, entre 16 y 1024. */
  points?: number;
  /** Ancho junto al cuerpo, en píxeles de CSS. Por defecto 5. */
  width?: number;
  /** Luz junto al cuerpo, de 0 a 1. Por defecto 0.45. */
  light?: number;
}

const STRIDE = 4;
/** Momento de un punto que todavía no existe. */
const NEVER = -1e6;

const VERTEX = /* glsl */ `
attribute vec4 before;
attribute vec4 start;
attribute vec4 end;
attribute vec4 after;
uniform vec2 uViewport;
uniform float uNow;
uniform float uSeconds;
uniform float uWidth;
varying float vFresh;
varying float vSide;

vec2 toPixels(vec4 clip) { return clip.xy / clip.w * uViewport * 0.5; }

void main() {
  vec4 here = position.x < 0.5 ? start : end;
  vec4 clip = projectionMatrix * viewMatrix * vec4(here.xyz, 1.0);
  vFresh = clamp(1.0 - (uNow - here.w) / uSeconds, 0.0, 1.0);
  vSide = position.y;
  gl_Position = clip;
  // Donde el anillo se cierra, el fin es más viejo que el inicio: ahí no hay tramo : )
  // Tampoco si el inicio aún no existe, o saldría una raya desde el origen.
  if (end.w <= start.w || start.w <= ${NEVER.toFixed(1)} || uNow - end.w > uSeconds || clip.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // En cada punto los dos tramos usan la misma tangente: comparten borde y no se encima la luz.
  vec4 from = position.x < 0.5 ? (before.w < start.w && before.w > ${NEVER.toFixed(1)} ? before : start) : start;
  vec4 to = position.x < 0.5 ? end : (after.w > end.w ? after : end);
  vec2 along = toPixels(projectionMatrix * viewMatrix * vec4(to.xyz, 1.0))
             - toPixels(projectionMatrix * viewMatrix * vec4(from.xyz, 1.0));
  float size = length(along);
  vec2 across = size > 1e-4 ? vec2(-along.y, along.x) / size : vec2(0.0);
  float halfWidth = 0.5 * uWidth * mix(0.35, 1.0, vFresh);
  gl_Position.xy += across * position.y * halfWidth * 2.0 / uViewport * clip.w;
}
`;

const FRAGMENT = /* glsl */ `
${FILM_GLSL}
uniform float uLight;
varying float vFresh;
varying float vSide;

void main() {
  float profile = 1.0 - vSide * vSide;
  gl_FragColor = expose(uLight * profile * vFresh * vFresh, 0.0);
}
`;

export class Trail extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  readonly seconds: number;
  readonly points: number;
  private readonly buffer: InstancedInterleavedBuffer;
  private readonly data: Float32Array;
  private readonly spacing: number;
  private now = 0;
  private lastSample = NEVER;
  private head = -1;

  constructor(film: Film, options: TrailOptions = {}) {
    const { seconds = 3, width = 5, light = 0.45 } = options;
    if (!(seconds > 0)) throw new RangeError(`La estela debe durar algo, no ${seconds} s`);
    const points = options.points ?? Math.min(1024, Math.max(16, Math.ceil(seconds * 48)));
    if (!(Number.isInteger(points) && points >= 4)) {
      throw new RangeError(`La estela necesita al menos 4 puntos enteros, no ${points}`);
    }
    const data = new Float32Array((points + 3) * STRIDE);
    const buffer = new InstancedInterleavedBuffer(data, STRIDE);
    buffer.setUsage(DynamicDrawUsage);

    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3),
    );
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    ['before', 'start', 'end', 'after'].forEach((name, i) =>
      geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, i * STRIDE)),
    );
    geometry.instanceCount = points;

    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        ...film.uniforms,
        uViewport: { value: new Vector2(1, 1) },
        uNow: { value: 0 },
        uSeconds: { value: seconds },
        uWidth: { value: width },
        uLight: { value: light },
      },
    });
    film.adopt(material);
    super(geometry, material);

    this.seconds = seconds;
    this.points = points;
    this.buffer = buffer;
    this.data = data;
    // Dos puntos de margen: el más viejo ya se apagó cuando el anillo lo pisa.
    this.spacing = seconds / (points - 2);
    this.frustumCulled = false; // la cinta se arma en el sombreador
    this.restart();
  }

  /** Avanza `dt` segundos con la punta en `position` (en coordenadas de la escena). */
  push(position: Vector3, dt: number): void {
    this.now += dt;
    // La punta sigue al cuerpo en cada cuadro; los puntos fijos van por tiempo, no por cuadro : )
    if (this.head < 0 || this.now - this.lastSample >= this.spacing) {
      if (this.head < 0) this.write(0, position, this.now - 1e-3);
      this.head = (this.head < 0 ? 1 : this.head + 1) % this.points;
      this.lastSample = this.now;
    }
    this.write(this.head, position, this.now);
    this.material.uniforms['uNow'].value = this.now;
    this.buffer.needsUpdate = true;
  }

  /** Cuánto de la estela se ve, en segundos; nunca más de lo que guarda. */
  setVisibleSeconds(seconds: number): void {
    this.material.uniforms['uSeconds'].value = Math.min(this.seconds, Math.max(0.05, seconds));
  }

  /** Olvida el camino, por ejemplo si el cuerpo salta a otro lugar. */
  restart(): void {
    for (let i = 3; i < this.data.length; i += STRIDE) this.data[i] = NEVER;
    this.head = -1;
    this.now = 0;
    this.buffer.needsUpdate = true;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
    super.dispose();
  }

  /** Three la llama antes de dibujar: aquí se sabe el tamaño real del lienzo. */
  override onBeforeRender(renderer: WebGLRenderer): void {
    renderer.getSize(this.material.uniforms['uViewport'].value as Vector2);
  }

  private write(slot: number, position: Vector3, time: number): void {
    this.put(slot + 1, position, time);
    // Copias en las puntas, para que los tramos de las orillas vean a sus vecinos.
    if (slot === this.points - 1) this.put(0, position, time);
    if (slot < 2) this.put(this.points + 1 + slot, position, time);
  }

  private put(index: number, position: Vector3, time: number): void {
    const at = index * STRIDE;
    this.data[at] = position.x;
    this.data[at + 1] = position.y;
    this.data[at + 2] = position.z;
    this.data[at + 3] = time;
  }
}
