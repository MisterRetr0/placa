/**
 * Formas, materiales y propiedades de masa de los cuerpos rígidos : )
 *
 * Son datos y cuentas, sin motor: la escena dibuja con las mismas piezas con las que
 * Rapier choca.
 *
 * Aproximaciones: la vértebra son un cilindro y dos cajas, sin descontar lo que se
 * enciman, y el arco solo se dibuja. Descentrar el centro de masa reparte la misma masa
 * como un cuerpo parejo más una masa puntual sobre el eje x local. Densidad, rebote y
 * roce son valores típicos, no de una muestra medida :C
 */

export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

export type RigidShape = 'sphere' | 'box' | 'cylinder' | 'vertebra';
export type RigidMaterialId = 'steel' | 'wood' | 'rubber' | 'glass' | 'bone';

export interface RigidMaterial {
  /** Nombre para mostrar. */
  readonly name: string;
  /** kg/m³. */
  readonly density: number;
  /** Coeficiente de restitución, de 0 a 1. */
  readonly restitution: number;
  /** Coeficiente de roce de Coulomb, sin unidad. */
  readonly friction: number;
}

export const RIGID_MATERIALS: Readonly<Record<RigidMaterialId, RigidMaterial>> = {
  steel: { name: 'Acero', density: 7850, restitution: 0.6, friction: 0.4 },
  wood: { name: 'Madera', density: 700, restitution: 0.45, friction: 0.55 },
  rubber: { name: 'Goma', density: 1100, restitution: 0.82, friction: 0.9 },
  glass: { name: 'Vidrio', density: 2500, restitution: 0.68, friction: 0.35 },
  bone: { name: 'Hueso', density: 1900, restitution: 0.3, friction: 0.6 },
};

/** Una pieza de la forma, con medidas como fracción del tamaño `s` del cuerpo. */
export type ShapePart =
  | { readonly kind: 'ball'; readonly radius: number; readonly at: Vec3 }
  | { readonly kind: 'cuboid'; readonly half: Vec3; readonly at: Vec3 }
  /** Eje a lo largo de y. */
  | {
      readonly kind: 'cylinder';
      readonly radius: number;
      readonly halfHeight: number;
      readonly at: Vec3;
    };

/** El volumen de una pieza, en s³. */
function partVolume(part: ShapePart): number {
  if (part.kind === 'ball') return (4 / 3) * Math.PI * part.radius ** 3;
  if (part.kind === 'cylinder') return Math.PI * part.radius ** 2 * 2 * part.halfHeight;
  return 8 * part.half[0] * part.half[1] * part.half[2];
}

/** Inercia propia de una pieza de masa 1, en s². */
function partInertia(part: ShapePart): Vec3 {
  if (part.kind === 'ball') {
    const i = 0.4 * part.radius ** 2;
    return [i, i, i];
  }
  if (part.kind === 'cylinder') {
    const r2 = part.radius ** 2;
    const side = (3 * r2 + (2 * part.halfHeight) ** 2) / 12;
    return [side, r2 / 2, side];
  }
  const [a, b, c] = part.half;
  return [(b * b + c * c) / 3, (a * a + c * c) / 3, (a * a + b * b) / 3];
}

/** El centro de la vértebra queda en z = 0: así su centro geométrico es su centro de masa. */
function centered(parts: readonly ShapePart[]): readonly ShapePart[] {
  const total = parts.reduce((sum, part) => sum + partVolume(part), 0);
  const middle = [0, 1, 2].map(
    (k) => parts.reduce((sum, part) => sum + partVolume(part) * part.at[k], 0) / total,
  );
  return parts.map((part) => ({
    ...part,
    at: [part.at[0] - middle[0], part.at[1] - middle[1], part.at[2] - middle[2]] as Vec3,
  }));
}

export const SHAPE_PARTS: Readonly<Record<RigidShape, readonly ShapePart[]>> = {
  sphere: [{ kind: 'ball', radius: 1, at: [0, 0, 0] }],
  box: [{ kind: 'cuboid', half: [0.85, 0.85, 0.85], at: [0, 0, 0] }],
  cylinder: [{ kind: 'cylinder', radius: 0.75, halfHeight: 1, at: [0, 0, 0] }],
  // Cuerpo, apófisis transversas y apófisis espinosa : )
  vertebra: centered([
    { kind: 'cylinder', radius: 0.62, halfHeight: 0.42, at: [0, 0, 0.35] },
    { kind: 'cuboid', half: [1.05, 0.13, 0.14], at: [0, 0, -0.35] },
    { kind: 'cuboid', half: [0.13, 0.16, 0.42], at: [0, 0, -0.72] },
  ]),
};

/** Hasta dónde llega lo macizo sobre el eje x, en unidades de `s`. */
const REACH: Readonly<Record<RigidShape, number>> = {
  sphere: 1,
  box: 0.85,
  cylinder: 0.75,
  vertebra: 0.62,
};

/** Lo más que se puede descentrar, como fracción de lo que la forma da de sí. */
export const MAX_OFFSET = 0.8;

export interface MassProperties {
  /** kg. */
  readonly mass: number;
  /** Centro de masa respecto al centro geométrico, en m y en ejes del cuerpo. */
  readonly center: Vec3;
  /** Momentos principales respecto al centro de masa, en kg·m². */
  readonly inertia: Vec3;
}

/** Masa, centro e inercia de una forma de tamaño `size` (m) y descentrada `offset` (0 a 0.8). */
export function massProperties(
  shape: RigidShape,
  material: RigidMaterialId,
  size: number,
  offset = 0,
): MassProperties {
  if (!(size > 0)) throw new RangeError(`Tamaño inválido: ${size}`);
  if (!(offset >= 0 && offset <= MAX_OFFSET)) throw new RangeError(`Descentre inválido: ${offset}`);
  const parts = SHAPE_PARTS[shape];
  const volume = parts.reduce((sum, part) => sum + partVolume(part), 0);
  const mass = RIGID_MATERIALS[material].density * volume * size ** 3;
  const uniform = [0, 0, 0];
  for (const part of parts) {
    const share = (mass * partVolume(part)) / volume;
    const own = partInertia(part);
    const [x, y, z] = part.at;
    uniform[0] += share * (own[0] + y * y + z * z) * size ** 2;
    uniform[1] += share * (own[1] + x * x + z * z) * size ** 2;
    uniform[2] += share * (own[2] + x * x + y * y) * size ** 2;
  }
  // Una fracción `offset` de la masa se va al punto `reach`; el centro queda en offset·reach.
  const reach = REACH[shape] * size;
  const rest = 1 - offset;
  const extra = mass * offset * rest * reach * reach; // ejes paralelos, ya reducido :D
  return {
    mass,
    center: [offset * reach, 0, 0],
    inertia: [rest * uniform[0], rest * uniform[1] + extra, rest * uniform[2] + extra],
  };
}
