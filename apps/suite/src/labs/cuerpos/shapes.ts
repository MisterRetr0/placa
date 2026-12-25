/**
 * Las mallas de cada forma, hechas con las mismas piezas con las que choca : )
 *
 * Miden `size = 1` y quedan centradas en el centro de masa; la escena solo las escala.
 */
import { massProperties, SHAPE_PARTS, type RigidShape, type ShapePart } from '@placa/physics';
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Las caras planas salen parejas con este material: las cajas van redondeadas. */
function piece(part: ShapePart): BufferGeometry {
  let geometry: BufferGeometry;
  if (part.kind === 'ball') geometry = new SphereGeometry(part.radius, 32, 20);
  else if (part.kind === 'cylinder') {
    geometry = new CylinderGeometry(part.radius, part.radius, 2 * part.halfHeight, 32, 1);
  } else {
    const [a, b, c] = part.half;
    geometry = new RoundedBoxGeometry(2 * a, 2 * b, 2 * c, 3, Math.min(a, b, c) * 0.45);
  }
  geometry.translate(...part.at);
  return geometry;
}

/** El arco que rodea el canal de la médula. Solo se dibuja: no choca. */
function arch(): BufferGeometry {
  const parts = SHAPE_PARTS.vertebra;
  const [body, wings] = parts;
  const radius = (body.at[2] - wings.at[2]) * 0.55;
  const geometry = new TorusGeometry(radius, 0.11, 12, 32);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, wings.at[2] + radius * 0.35);
  return geometry;
}

export function createShape(shape: RigidShape, offset: number): BufferGeometry {
  const pieces = SHAPE_PARTS[shape].map(piece);
  if (shape === 'vertebra') pieces.push(arch());
  // Unas piezas traen índice y otras no: hay que igualarlas para unirlas.
  const loose = pieces.map((geometry) => (geometry.index ? geometry.toNonIndexed() : geometry));
  const whole = mergeGeometries(loose);
  for (const geometry of new Set([...pieces, ...loose])) geometry.dispose();
  const [x, y, z] = massProperties(shape, 'wood', 1, offset).center;
  whole.translate(-x, -y, -z);
  whole.computeBoundingSphere();
  return whole;
}

/** Aristas de una caja lisa, para el borde de la bandeja. */
export function createFrame(half: number, height: number): BufferGeometry {
  const box = new BoxGeometry(2 * half, height, 2 * half);
  box.translate(0, height / 2, 0);
  return box;
}
