/**
 * La placa del mapa: dos vidrios y, en medio, la emulsión donde se ven los péndulos : )
 *
 * Destellos: la luz sigue a cada péndulo con un retraso de `LIGHT_LAG`. Lo que va y viene más
 * de tres veces por segundo llega aplanado, y lo que oscila más lento no es un destello. En el
 * caos cada píxel cambia por su cuenta y una zona entera casi no cambia. `scripts/measure-flashes.mjs`
 * lo mide en pantalla.
 */
import {
  BoxGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  type Texture,
} from 'three';
import type { AngleWindow } from '@placa/physics';
import { wrapAngle } from '@placa/physics';
import { FILM_GLSL } from '@placa/render';
import type { LabStage } from '../../lab.js';
import { toWindow } from './rules.js';

/** Lado de la placa, en unidades de la escena. */
export const SIDE = 4.2;
const THICKNESS = 0.14;

const VERTEX = /* glsl */ `
varying vec2 vPlate;
void main() {
  vPlate = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const GLASS = /* glsl */ `
${FILM_GLSL}
uniform float uLight;
varying vec2 vPlate;
void main() {
  vec2 inside = min(vPlate, 1.0 - vPlate);
  float edge = min(inside.x, inside.y);
  float light = uLight * (1.0 + 7.0 * exp(-edge / 0.004) + 2.0 * exp(-edge / 0.03));
  gl_FragColor = expose(light, 0.0);
}
`;

const EMULSION = /* glsl */ `
${FILM_GLSL}
uniform sampler2D uField;
uniform vec2 uOffset;
uniform float uScale;
uniform vec2 uSpot;
uniform float uPixel;
varying vec2 vPlate;

/** Una raya de grosor parejo en pantalla. */
float line(float at, float width) {
  float soft = fwidth(at);
  return 1.0 - smoothstep(width, width + soft * 1.5, abs(at));
}

void main() {
  vec2 field = texture2D(uField, (vPlate - 0.5) * uScale + 0.5 + uOffset).rg;
  float relief = field.g * 2.0 - 1.0;
  float bright = field.r * field.r * (3.0 - 2.0 * field.r);
  float light = 0.02 + 0.52 * bright + 0.22 * relief * (0.3 + bright);
  // Las orillas de la emulsión se desvanecen dentro del vidrio.
  vec2 inside = min(vPlate, 1.0 - vPlate);
  light *= smoothstep(0.0, 0.018, min(inside.x, inside.y));

  // El punto elegido: dos hilos que dicen sus ángulos en las orillas y un aro teñido.
  vec2 away = vPlate - uSpot;
  float reach = length(away);
  float clear = smoothstep(0.02, 0.05, reach);
  float threads = max(line(away.x, 0.0004), line(away.y, 0.0004)) * clear;
  float ring = 1.0 - smoothstep(0.0025, 0.0025 + 1.5 * fwidth(reach), abs(reach - 0.017));
  float dot_ = 1.0 - smoothstep(0.004, 0.004 + 1.5 * fwidth(reach), reach);
  light = mix(max(0.0, light), 0.55, threads * 0.4);
  float mark = max(ring, dot_);
  gl_FragColor = expose(mix(light, 1.0, mark), mark);
}
`;

/** El fondo de la emulsión tapa la cuadrícula: detrás de un dato no va un adorno. */
const BACKING = /* glsl */ `
${FILM_GLSL}
void main() { gl_FragColor = vec4(uBackground, 0.86); }
`;

const WALL = /* glsl */ `
${FILM_GLSL}
varying vec2 vPlate;
void main() {
  float across = abs(vPlate.y * 2.0 - 1.0);
  gl_FragColor = expose(0.07 + 0.1 * across * across * across, 0.0);
}
`;

export interface Plate {
  readonly group: Group;
  setField(texture: Texture): void;
  /** Qué ventana se ve y cuál es la que está calculada: al aumentar difieren un momento. */
  setView(view: AngleWindow, field: AngleWindow): void;
  setSpot(view: AngleWindow, a: number, b: number): void;
  dispose(): void;
}

export function createPlate(stage: LabStage): Plate {
  const own: { dispose(): void }[] = [];
  const make = (
    fragmentShader: string,
    uniforms: ShaderMaterial['uniforms'] = {},
    pigment = false,
  ): ShaderMaterial => {
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader,
      side: 2,
      uniforms: { ...stage.film.uniforms, ...uniforms },
    });
    stage.film.adopt(material, pigment);
    own.push(material);
    return material;
  };
  const emulsion = {
    uField: { value: null as Texture | null },
    uOffset: { value: new Vector2() },
    uScale: { value: 1 },
    uSpot: { value: new Vector2(0.5, 0.5) },
  };
  const sheet = new PlaneGeometry(SIDE, SIDE);
  const slab = new BoxGeometry(SIDE, THICKNESS, SIDE).rotateX(Math.PI / 2);
  // Solo los cuatro cantos: las caras grandes son las dos hojas de vidrio.
  const index = slab.getIndex();
  if (index) {
    const kept = slab.groups
      .filter(({ materialIndex }) => materialIndex !== 2 && materialIndex !== 3)
      .flatMap(({ start, count }) =>
        Array.from({ length: count }, (_, i) => index.getX(start + i)),
      );
    slab.setIndex(kept);
    slab.clearGroups();
  }
  own.push(sheet, slab);

  const group = new Group();
  const backing = new Mesh(sheet, make(BACKING, {}, true));
  backing.renderOrder = -1; // tapar no conmuta: va antes que todo lo que suma
  const front = new Mesh(sheet, make(GLASS, { uLight: { value: 0.03 } }));
  const back = new Mesh(sheet, make(GLASS, { uLight: { value: 0.02 } }));
  front.position.z = THICKNESS / 2;
  back.position.z = -THICKNESS / 2;
  group.add(
    backing,
    back,
    new Mesh(slab, make(WALL)),
    new Mesh(sheet, make(EMULSION, emulsion)),
    front,
  );

  return {
    group,
    setField(texture) {
      emulsion.uField.value = texture;
    },
    setView(view, field) {
      emulsion.uScale.value = view.span / field.span;
      emulsion.uOffset.value.set(
        wrapAngle(view.a - field.a) / field.span,
        wrapAngle(view.b - field.b) / field.span,
      );
    },
    setSpot(view, a, b) {
      emulsion.uSpot.value.set(...toWindow(view, a, b));
    },
    dispose() {
      for (const resource of own) resource.dispose();
      group.removeFromParent();
    },
  };
}
