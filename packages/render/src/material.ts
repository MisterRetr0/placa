/**
 * Material radiográfico: el borde brilla más que el centro porque ahí el rayo
 * atraviesa más pared :D
 *
 * Aproximación: el espesor se estima con el ángulo entre la superficie y la mirada, no
 * midiendo el recorrido del rayo. Por eso las caras planas salen parejas: usa formas
 * redondeadas :C
 */
import { DoubleSide, ShaderMaterial } from 'three';
import { FILM_GLSL, type Film } from './film.js';

export interface RadiographicOptions {
  /** Luz de una pared vista de frente, de 0 a 1. Por defecto 0.05. */
  base?: number;
  /** Luz extra de una pared vista de canto. Por defecto 1. */
  rim?: number;
  /** Qué tan fino es el borde: más alto, más fino. Por defecto 3.2. */
  power?: number;
  /** Trabéculas de hueso: tramas por unidad de longitud del cuerpo. 0 (por defecto) es liso. */
  trabeculae?: number;
  /** De 0 (color de cuerpo) a 1 (tinte). Por defecto 0. */
  dye?: number;
  /** Más espeso que translúcido: tapa en parte lo de atrás. Dibújalo al final (`renderOrder`). */
  pigment?: boolean;
}

const VERTEX = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vObject;

void main() {
  vec4 local = vec4(position, 1.0);
  vec3 direction = normal;
  #ifdef USE_INSTANCING
    local = instanceMatrix * local;
    direction = mat3(instanceMatrix) * direction;
  #endif
  vec4 view = modelViewMatrix * local;
  vObject = position;
  vNormal = normalMatrix * direction;
  vView = -view.xyz;
  gl_Position = projectionMatrix * view;
}
`;

const FRAGMENT = /* glsl */ `
${FILM_GLSL}
uniform float uBase;
uniform float uRim;
uniform float uPower;
uniform float uTrabeculae;
uniform float uDyeAmount;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vObject;

// Un giroide torcido parece hueso esponjoso y cuesta seis senos, no 27 celdas de ruido :D
float trabeculae(vec3 p) {
  p += 0.55 * sin(p.yzx * 0.7 + 1.3);
  float sheet = abs(dot(sin(p), cos(p.zxy)));
  return 1.0 - smoothstep(0.05, 0.75, sheet);
}

void main() {
  float facing = abs(dot(normalize(vNormal), normalize(vView)));
  float light = uBase + uRim * pow(1.0 - facing, uPower);
  if (uTrabeculae > 0.0) {
    light = light * 0.7 + trabeculae(vObject * uTrabeculae * 6.2832) * (0.06 + 0.22 * light);
  }
  // Cerca de la orilla, facing² crece parejo hacia adentro: dividido entre su cambio por
  // píxel da la distancia a la orilla, y con ella un borde suave sin pagar MSAA :D
  float square = facing * facing;
  light *= clamp(square / max(fwidth(square), 1e-6), 0.0, 1.0);
  #ifdef PIGMENT
    gl_FragColor = exposePigment(light * (1.0 + 1.2 * uDyeAmount), uDyeAmount);
  #else
    gl_FragColor = expose(light, uDyeAmount);
  #endif
}
`;

export class RadiographicMaterial extends ShaderMaterial {
  constructor(film: Film, options: RadiographicOptions = {}) {
    const { base = 0.05, rim = 1, power = 3.2, trabeculae = 0, dye = 0, pigment = false } = options;
    super({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      defines: pigment ? { PIGMENT: '' } : {},
      side: DoubleSide, // la pared de atrás también cuenta: es translúcido
      uniforms: {
        ...film.uniforms,
        uBase: { value: base },
        uRim: { value: rim },
        uPower: { value: power },
        uTrabeculae: { value: trabeculae },
        uDyeAmount: { value: dye },
      },
    });
    film.adopt(this, pigment);
  }

  /** De 0 (color de cuerpo) a 1 (tinte). */
  get dye(): number {
    return this.uniforms['uDyeAmount'].value as number;
  }
  set dye(amount: number) {
    this.uniforms['uDyeAmount'].value = Math.min(1, Math.max(0, amount));
  }
}
