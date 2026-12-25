/**
 * La película: lo que comparten todos los materiales de una placa.
 *
 * En una placa oscura los cuerpos suman luz. En una clara sumar luz no se ve, así que
 * la absorben como una tinción (Beer-Lambert: la luz que pasa es Tᵈᵉⁿˢⁱᵈᵃᵈ). Las dos
 * mezclas son conmutativas: da igual el orden de dibujo y no hay que ordenar nada :D
 *
 * El pigmento es la excepción: una gota espesa que tapa en parte lo de atrás. Es para el
 * tinte, que mezclado con varias paredes acabaría gris justo cuando importa.
 *
 * Aproximación: se mezcla con los valores que van a la pantalla, no en luz lineal. Así
 * los colores son exactamente los de la paleta y no hace falta una pasada extra :C
 */
import {
  Color,
  CustomBlending,
  LinearSRGBColorSpace,
  OneFactor,
  OneMinusDstColorFactor,
  SrcColorFactor,
  OneMinusSrcAlphaFactor,
  SrcAlphaFactor,
  ZeroFactor,
  type Material,
} from 'three';
import { hexToRgb, isDark, type Hex, type Palette } from './palette.js';

/** Va al inicio de cada sombreador de fragmentos que use `film.uniforms`. */
export const FILM_GLSL = /* glsl */ `
uniform vec3 uBackground;
uniform vec3 uBody;
uniform vec3 uDye;
uniform bool uEmissive;
uniform float uGrainSize;
uniform float uGrain;

// Grano fijo, como el de una película de verdad: no parpadea. De −0.5 a 0.5 : )
float filmGrain() {
  vec3 p = fract(vec3(floor(gl_FragCoord.xy / uGrainSize).xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return (fract((p.x + p.y) * p.z) - 0.5) * uGrain;
}

// light: cuánto cuerpo atraviesa el rayo. dye: 0 color de cuerpo, 1 tinte.
vec4 expose(float light, float dye) {
  vec3 color = mix(uBody, uDye, dye);
  light *= 1.0 + 0.16 * filmGrain();
  if (uEmissive) return vec4(color * light, 1.0);
  return vec4(pow(clamp(color / uBackground, 0.02, 1.0), vec3(light)), 1.0);
}

// Lo mismo, para un material adoptado como pigmento.
vec4 exposePigment(float light, float dye) {
  light *= 1.0 + 0.16 * filmGrain();
  return vec4(mix(uBody, uDye, dye), clamp(light, 0.0, 1.0));
}
`;

/** Los valores de la paleta tal cual, sin pasar a luz lineal. */
const setRaw = (color: Color, hex: Hex): void => {
  color.setRGB(...hexToRgb(hex), LinearSRGBColorSpace);
};

export class Film {
  /** Se comparten por referencia: cambiar la paleta aquí la cambia en todos los materiales. */
  readonly uniforms = {
    uBackground: { value: new Color() },
    uBody: { value: new Color() },
    uDye: { value: new Color() },
    uEmissive: { value: true },
    uGrainSize: { value: 1 },
    uGrain: { value: 1 },
  };
  private readonly materials = new Set<Material>();
  private current: Palette;

  constructor(palette: Palette) {
    this.current = palette;
    this.setPalette(palette);
  }

  get palette(): Palette {
    return this.current;
  }

  setPalette(palette: Palette): void {
    this.current = palette;
    setRaw(this.uniforms.uBackground.value, palette.background);
    setRaw(this.uniforms.uBody.value, palette.body);
    setRaw(this.uniforms.uDye.value, palette.dye);
    this.uniforms.uEmissive.value = isDark(palette);
    for (const material of this.materials) this.applyBlending(material);
  }

  /** Deja el material translúcido y con la mezcla de la placa actual, y de las que vengan. */
  adopt(material: Material, pigment = false): void {
    material.transparent = true;
    material.depthWrite = false;
    material.depthTest = false; // un cuerpo nunca tapa a otro, solo se suma a él
    material.blending = CustomBlending;
    // El lienzo se queda opaco: si no, la página de atrás se cuela por los cuerpos :o
    material.blendSrcAlpha = ZeroFactor;
    material.blendDstAlpha = OneFactor;
    if (pigment) {
      material.blendSrc = SrcAlphaFactor;
      material.blendDst = OneMinusSrcAlphaFactor;
      return; // igual en todas las placas: no hay nada que actualizar después
    }
    this.applyBlending(material);
    this.materials.add(material);
    const forget = () => {
      this.materials.delete(material);
      material.removeEventListener('dispose', forget);
    };
    material.addEventListener('dispose', forget);
  }

  private applyBlending(material: Material): void {
    const emissive = this.uniforms.uEmissive.value;
    // Oscura: s + d·(1 − s). Es sumar, pero lo muy expuesto se satura suave en vez de cortarse.
    // Clara: s·d, la luz que deja pasar cada capa.
    material.blendSrc = emissive ? OneMinusDstColorFactor : ZeroFactor;
    material.blendDst = emissive ? OneFactor : SrcColorFactor;
  }
}
