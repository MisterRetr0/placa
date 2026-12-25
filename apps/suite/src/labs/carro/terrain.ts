/**
 * El suelo: una malla de líneas que sigue al carro y copia la altura del modelo : )
 *
 * Las líneas no se deslizan con él: la ventana salta de cuadro en cuadro, así que cada colina
 * se queda donde está. Lo lejano se apaga para que no se vea el borde.
 */
import { FILM_GLSL } from '@placa/render';
import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  LineSegments,
  ShaderMaterial,
  Vector2,
} from 'three';
import type { LabStage } from '../../lab.js';

/** Lado de un cuadro (m), muestras por cuadro y cuadros a cada lado. */
const CELL = 0.5;
const SAMPLES = 3;
const HALF = 14;
const SIDE = HALF * 2 * SAMPLES + 1;

const VERTEX = /* glsl */ `
uniform vec2 uCenter;
uniform float uRelief;
varying float vNear;
varying float vHigh;
void main() {
  vNear = 1.0 - smoothstep(2.5, ${(HALF * CELL).toFixed(1)}, distance(position.xz, uCenter));
  vHigh = clamp(position.y / max(uRelief, 0.05), -1.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;
const FRAGMENT = /* glsl */ `
${FILM_GLSL}
varying float vNear;
varying float vHigh;
void main() {
  // Las cimas brillan más que las hondonadas: el relieve se lee sin sombras : )
  gl_FragColor = expose((0.3 + 0.2 * vHigh) * vNear, 0.0);
}
`;

export interface Terrain {
  readonly lines: LineSegments;
  /** Centra la ventana en (x, z), en m. Solo recalcula si cambió de cuadro o de relieve. */
  follow(x: number, z: number): void;
  /** El suelo cambió: se recalcula en el próximo `follow`. */
  invalidate(relief: number): void;
  dispose(): void;
}

export function createTerrain(stage: LabStage, height: (x: number, z: number) => number): Terrain {
  const rows = HALF * 2 + 1;
  // Cada línea guarda sus muestras y el índice une vecinas: nada se calcula dos veces.
  const positions = new Float32Array(rows * SIDE * 2 * 3);
  const indices: number[] = [];
  for (let line = 0; line < rows * 2; line++) {
    for (let i = 0; i + 1 < SIDE; i++) indices.push(line * SIDE + i, line * SIDE + i + 1);
  }
  const geometry = new BufferGeometry();
  const at = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', at);
  geometry.setIndex(indices);
  const center = new Vector2();
  const relief = { value: 0 };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { ...stage.film.uniforms, uCenter: { value: center }, uRelief: relief },
  });
  stage.film.adopt(material);
  const lines = new LineSegments(geometry, material);
  lines.frustumCulled = false;

  let cellX = Number.NaN;
  let cellZ = Number.NaN;

  function rebuild(): void {
    let k = 0;
    const put = (x: number, z: number): void => {
      positions[k++] = x;
      positions[k++] = height(x, z);
      positions[k++] = z;
    };
    for (const along of [true, false]) {
      for (let row = -HALF; row <= HALF; row++) {
        for (let i = 0; i < SIDE; i++) {
          const run = (i / SAMPLES - HALF) * CELL;
          if (along) put(cellX * CELL + run, (cellZ + row) * CELL);
          else put((cellX + row) * CELL, cellZ * CELL + run);
        }
      }
    }
    at.needsUpdate = true;
  }

  return {
    lines,
    follow(x, z) {
      center.set(x, z);
      const nextX = Math.round(x / CELL);
      const nextZ = Math.round(z / CELL);
      if (nextX === cellX && nextZ === cellZ) return;
      cellX = nextX;
      cellZ = nextZ;
      rebuild();
    },
    invalidate(amplitude) {
      relief.value = amplitude;
      cellX = Number.NaN;
    },
    dispose() {
      lines.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
