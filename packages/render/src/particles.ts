/**
 * Polvo en órbita: muchos granos que se mueven enteros dentro del sombreador :D
 *
 * No guarda nada por grano. Cada uno saca su órbita de su número de instancia, así que
 * cambiar cuántos hay, o moverlos, no pide memoria ni trabajo del procesador.
 *
 * Aproximación: órbitas circulares con la tercera ley de Kepler (ω ∝ r^-3/2) y sin
 * choques ni atracción entre granos. Es decoración con sentido, no una simulación :C
 */
import {
  BufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
} from 'three';
import { FILM_GLSL, type Film } from './film.js';

export interface ParticleOptions {
  /** Radio de la órbita más chica, en unidades de la escena. Por defecto 1.6. */
  inner?: number;
  /** Radio de la órbita más grande. Por defecto 4.5. */
  outer?: number;
  /** Grosor del disco, en unidades de la escena. Por defecto 0.5. */
  thickness?: number;
  /** Velocidad angular a radio 1, en rad/s. Por defecto 0.9. */
  speed?: number;
  /** Lado de un grano, en píxeles de CSS. Por defecto 2.2. */
  size?: number;
  /** Cuántos granos hay al empezar. Por defecto 10 000. */
  count?: number;
}

const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uInner;
uniform float uOuter;
uniform float uThickness;
uniform float uSpeed;
uniform float uSize;
uniform float uRatio;
uniform vec2 uViewport;
varying vec2 vCorner;
varying float vLight;

// Tres números de 0 a 1 a partir del número del grano (hash de enteros, sin senos).
vec3 scatter(uint n) {
  uvec3 v = uvec3(n, n * 7u + 3u, n * 13u + 11u) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v) / 4294967295.0;
}

void main() {
  vec3 seed = scatter(uint(gl_InstanceID));
  vec3 other = scatter(uint(gl_InstanceID) + 7919u * 1024u);
  // Juntos en surcos, como los anillos de un planeta : )
  float band = seed.x + 0.035 * sin(seed.x * 44.0);
  float radius = mix(uInner, uOuter, clamp(band, 0.0, 1.0));
  float angle = seed.y * 6.2832 + uTime * uSpeed * pow(radius, -1.5);
  float height = (seed.z - 0.5 + other.x - 0.5) * uThickness * (0.35 + 0.65 * band);
  height += 0.12 * uThickness * sin(angle * 2.0 + other.y * 6.2832);
  vec4 clip = projectionMatrix * viewMatrix * vec4(radius * cos(angle), height, radius * sin(angle), 1.0);
  // Nunca menos de un píxel real: algo más chico titilaría al moverse.
  float side = max(1.0 / uRatio, uSize * (0.55 + other.z));
  clip.xy += position.xy * side / uViewport * clip.w;
  gl_Position = clip;
  vCorner = position.xy;
  vLight = 0.35 + 0.65 * other.y;
}
`;

const FRAGMENT = /* glsl */ `
${FILM_GLSL}
uniform float uLight;
varying vec2 vCorner;
varying float vLight;

void main() {
  float round = max(0.0, 1.0 - 0.5 * dot(vCorner, vCorner));
  gl_FragColor = expose(uLight * vLight * round, 0.0);
}
`;

/** Luz de un grano cuando hay `REFERENCE`; con más granos cada uno alumbra menos. */
const LIGHT = 0.34;
const REFERENCE = 10_000;

export class ParticleCloud extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor(film: Film, options: ParticleOptions = {}) {
    const { inner = 1.6, outer = 4.5, thickness = 0.5, speed = 0.9, size = 2.2 } = options;
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3),
    );
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        ...film.uniforms,
        uTime: { value: 0 },
        uInner: { value: inner },
        uOuter: { value: outer },
        uThickness: { value: thickness },
        uSpeed: { value: speed },
        uSize: { value: size },
        uRatio: { value: 1 },
        uViewport: { value: new Vector2(1, 1) },
        uLight: { value: LIGHT },
      },
    });
    film.adopt(material);
    super(geometry, material);
    this.frustumCulled = false; // los granos se colocan en el sombreador
    this.grains = options.count ?? REFERENCE;
  }

  get grains(): number {
    return this.geometry.instanceCount;
  }
  set grains(value: number) {
    const count = Math.max(0, Math.floor(value));
    this.geometry.instanceCount = count;
    // Menos que proporcional: una nube densa debe verse densa, pero no quemarse.
    const light = LIGHT * Math.min(1, (REFERENCE / Math.max(1, count)) ** 0.62);
    this.material.uniforms['uLight'].value = light;
  }

  /** Segundos de vida de la nube. Déjalo quieto para pausarla. */
  set time(seconds: number) {
    this.material.uniforms['uTime'].value = seconds;
  }

  override onBeforeRender(renderer: WebGLRenderer): void {
    renderer.getSize(this.material.uniforms['uViewport'].value as Vector2);
    this.material.uniforms['uRatio'].value = renderer.getPixelRatio();
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
    super.dispose();
  }
}
