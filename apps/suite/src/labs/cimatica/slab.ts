/**
 * La placa: dos caras, un canto y, dentro, el dibujo tenue de cómo vibra : )
 *
 * Se ondula despacio, como bajo una luz estroboscópica. Dibujada a su ritmo de verdad sería
 * un parpadeo, y además no se vería nada :C
 *
 * El hundimiento está exagerado: el de una placa real no llega a una décima de milímetro.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
} from 'three';
import { FILM_GLSL } from '@placa/render';
import type { LabStage } from '../../lab.js';
import { SIDE } from './rules.js';

/** Altura de una cresta, en unidades de la escena. */
const SWELL = 0.055;
/** Segundos de una ondulación completa. */
const PERIOD = 2.6;
/** Con qué rapidez la placa pasa de una figura a otra, en 1/s. */
const EASE = 7;
/** Hasta dónde sube la arena que va por el aire. */
const FLOAT = 0.07;

const VERTEX = /* glsl */ `
attribute float aField;
attribute vec2 aSlope;
uniform float uWave;
uniform float uHeight;
uniform float uSwell;
uniform float uFloat;
varying vec2 vPlate;
varying vec2 vSlope;
varying float vField;

void main() {
  vPlate = uv;
  vField = aField;
  vSlope = aSlope * uWave;
  // La arena flota donde la placa la lanza, y en las líneas quietas toca la placa.
  float y = uHeight + uSwell * aField * uWave + uFloat * abs(aField);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, y, position.z, 1.0);
}
`;

const EDGE = /* glsl */ `
  // Distancia a la orilla, en lados de placa; el píxel de la orilla sale suave.
  vec2 inside = min(vPlate, 1.0 - vPlate);
  float edge = min(inside.x, inside.y);
`;

/** Una cara: vidrio tenue, más luz en la orilla y un relieve que sigue la onda. */
const FACE = /* glsl */ `
${FILM_GLSL}
uniform float uLight;
uniform float uVeil;
varying vec2 vPlate;
varying vec2 vSlope;
varying float vField;

void main() {
  ${EDGE}
  float rim = 0.34 * exp(-edge / 0.006) + 0.1 * exp(-edge / 0.05);
  float relief = dot(vSlope, vec2(-0.6, -0.8));
  float light = uLight * (1.0 + 0.55 * relief) + rim * uLight * 9.0;
  // Lo de adentro: más material trabajando donde más se dobla.
  light += uVeil * vField * vField;
  gl_FragColor = expose(max(0.0, light), 0.0);
}
`;

const SAND = /* glsl */ `
${FILM_GLSL}
uniform sampler2D uGrains;
uniform vec2 uShare;
varying vec2 vPlate;
varying vec2 vSlope;
varying float vField;

void main() {
  vec2 grains = texture2D(uGrains, vPlate).rg;
  // Un montón de granos se satura suave: nunca es más blanco que el blanco.
  float light = 1.0 - exp(-dot(grains, uShare));
  gl_FragColor = expose(light, 0.0);
}
`;

const WALL_VERTEX = /* glsl */ `
attribute float aField;
attribute float aDepth;
uniform float uWave;
uniform float uSwell;
uniform float uThickness;
varying float vDepth;

void main() {
  vDepth = aDepth;
  float y = uSwell * aField * uWave - uThickness * aDepth;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, y, position.z, 1.0);
}
`;

/** El canto: el rayo atraviesa la placa de lado y por eso brilla más arriba y abajo. */
const WALL = /* glsl */ `
${FILM_GLSL}
varying float vDepth;

void main() {
  float light = 0.1 + 0.16 * pow(abs(vDepth * 2.0 - 1.0), 3.0);
  gl_FragColor = expose(light, 0.0);
}
`;

export interface Slab {
  readonly group: Group;
  /** La figura a la que va, en la malla cuadrada del modelo. */
  setField(field: Float32Array): void;
  /** Grosor, en unidades de la escena. */
  setThickness(thickness: number): void;
  setGrains(texture: Texture): void;
  /** Cuánto se ondula, de 0 a 1. */
  setStrength(strength: number): void;
  /** Avanza la ondulación lenta `dt` segundos simulados. */
  sway(dt: number): void;
  /** Acerca la figura que se ve a la pedida; `dt` en segundos de reloj. */
  ease(dt: number): void;
  /** Altura de la cara de abajo en un punto de la placa (0..1), en unidades de la escena. */
  under(u: number, v: number): number;
  dispose(): void;
}

export function createSlab(stage: LabStage, size: number): Slab {
  const shared = {
    uWave: { value: 0 },
    uSwell: { value: SWELL },
    uThickness: { value: 0.1 },
  };
  const target = new Float32Array(size * size);
  const shown = new Float32Array(size * size);
  const slope = new Float32Array(size * size * 2);

  // PlaneGeometry pone la fila 0 arriba (v = 1); aquí la fila 0 es v = 0, como en el modelo.
  const sheet = new PlaneGeometry(SIDE, SIDE, size - 1, size - 1);
  const place = sheet.getAttribute('position');
  const uv = sheet.getAttribute('uv');
  for (let j = 0, k = 0; j < size; j++) {
    for (let i = 0; i < size; i++, k++) {
      const u = i / (size - 1);
      const v = j / (size - 1);
      place.setXYZ(k, (u - 0.5) * SIDE, 0, (v - 0.5) * SIDE);
      uv.setXY(k, u, v);
    }
  }
  const field = new BufferAttribute(shown, 1);
  sheet.setAttribute('aField', field);
  sheet.setAttribute('aSlope', new BufferAttribute(slope, 2));

  // El canto sigue la orilla de las caras, en orden.
  const last = size - 1;
  const border = [
    ...Array.from({ length: last }, (_, i) => i),
    ...Array.from({ length: last }, (_, j) => j * size + last),
    ...Array.from({ length: last }, (_, i) => last * size + last - i),
    ...Array.from({ length: last + 1 }, (_, j) => (last - j) * size),
  ];
  const wall = new BufferGeometry();
  const wallPlace = new Float32Array(border.length * 6);
  const wallDepth = new Float32Array(border.length * 2);
  const wallField = new Float32Array(border.length * 2);
  const wallIndex: number[] = [];
  border.forEach((at, i) => {
    for (const depth of [0, 1]) {
      const k = i * 2 + depth;
      wallPlace.set([place.getX(at), 0, place.getZ(at)], k * 3);
      wallDepth[k] = depth;
    }
    if (i > 0) wallIndex.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  wall.setAttribute('position', new BufferAttribute(wallPlace, 3));
  wall.setAttribute('aDepth', new BufferAttribute(wallDepth, 1));
  wall.setAttribute('aField', new BufferAttribute(wallField, 1));
  wall.setIndex(wallIndex);

  const materials: ShaderMaterial[] = [];
  const make = (
    vertexShader: string,
    fragmentShader: string,
    uniforms: ShaderMaterial['uniforms'],
  ): ShaderMaterial => {
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      side: 2, // se ve también desde abajo del canto
      uniforms: { ...stage.film.uniforms, ...shared, ...uniforms },
    });
    stage.film.adopt(material);
    materials.push(material);
    return material;
  };
  const face = (light: number, veil: number, height: number): ShaderMaterial =>
    make(VERTEX, FACE, {
      uLight: { value: light },
      uVeil: { value: veil },
      uHeight: { value: height },
      uFloat: { value: 0 },
    });
  const top = face(0.05, 0, 0);
  const core = face(0.012, 0.1, -0.05);
  const bottom = face(0.03, 0, -0.1);
  const grains = { value: null as Texture | null };
  const sand = (resting: number, flying: number, float: number): ShaderMaterial =>
    make(VERTEX, SAND, {
      uGrains: grains,
      uShare: { value: [resting, flying] },
      uHeight: { value: 0.004 },
      uFloat: { value: float },
    });
  const resting = sand(2.6, 0, 0);
  const flying = sand(0, 1.8, FLOAT);

  const group = new Group();
  for (const material of [bottom, core, top, resting, flying]) {
    group.add(new Mesh(sheet, material));
  }
  group.add(new Mesh(wall, make(WALL_VERTEX, WALL, {})));
  for (const mesh of group.children) mesh.frustumCulled = false; // el alto lo pone el sombreador

  let phase = 0;
  let settled = false;

  function refresh(): void {
    for (let j = 0, k = 0; j < size; j++) {
      for (let i = 0; i < size; i++, k++) {
        const left = shown[i > 0 ? k - 1 : k];
        const right = shown[i < last ? k + 1 : k];
        const back = shown[j > 0 ? k - size : k];
        const front = shown[j < last ? k + size : k];
        // Por media celda de 1/size: queda cerca de 1 en las figuras más finas.
        slope[k * 2] = (right - left) * 3;
        slope[k * 2 + 1] = (front - back) * 3;
      }
    }
    border.forEach((at, i) => (wallField[i * 2] = wallField[i * 2 + 1] = shown[at]));
    for (const attribute of [field, sheet.getAttribute('aSlope'), wall.getAttribute('aField')]) {
      attribute.needsUpdate = true;
    }
  }

  return {
    group,
    setField(next) {
      target.set(next);
      settled = false;
    },
    setThickness(thickness) {
      shared.uThickness.value = thickness;
      core.uniforms['uHeight'].value = -thickness / 2;
      bottom.uniforms['uHeight'].value = -thickness;
    },
    setGrains(texture) {
      grains.value = texture;
    },
    setStrength(strength) {
      shared.uSwell.value = SWELL * strength;
    },
    sway(dt) {
      phase = (phase + (dt / PERIOD) * 2 * Math.PI) % (2 * Math.PI);
      shared.uWave.value = Math.sin(phase);
    },
    ease(dt) {
      if (settled) return;
      const share = 1 - Math.exp(-EASE * dt);
      let gap = 0;
      for (let k = 0; k < shown.length; k++) {
        const step = target[k] - shown[k];
        gap = Math.max(gap, Math.abs(step));
        shown[k] += step * share;
      }
      if (gap < 1e-3) {
        shown.set(target);
        settled = true;
      }
      refresh();
    },
    under(u, v) {
      const k = Math.round(v * last) * size + Math.round(u * last);
      return shared.uSwell.value * shown[k] * shared.uWave.value - shared.uThickness.value;
    },
    dispose() {
      sheet.dispose();
      wall.dispose();
      for (const material of materials) material.dispose();
      group.removeFromParent();
    },
  };
}
