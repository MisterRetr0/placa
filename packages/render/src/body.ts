/** Un cuerpo con interior: pared, capas y centro de masa : ) */
import { Group, Mesh, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import type { Film } from './film.js';
import { RadiographicMaterial, type RadiographicOptions } from './material.js';

export interface BodyOptions {
  /** Forma de la pared, centrada en su centro de masa. Es tuya: `dispose()` no la libera. */
  geometry: BufferGeometry;
  /** Aspecto de la pared. */
  shell?: RadiographicOptions;
  /** Tamaño de cada capa interior respecto a la pared, de 0 a 1. Por defecto una, a 0.62. */
  layers?: readonly number[];
  /** Aspecto de las capas interiores. */
  inner?: RadiographicOptions;
  /** Radio del centro de masa, en unidades del cuerpo. 0 lo quita. */
  core?: number;
}

export class RadiographicBody extends Group {
  private readonly coreMaterial: RadiographicMaterial | undefined;
  private readonly owned: { dispose(): void }[] = [];
  private readonly inner: Mesh[] = [];

  constructor(film: Film, options: BodyOptions) {
    super();
    const { geometry, shell, layers = [0.62], inner, core = defaultCore(geometry) } = options;
    const wall = new RadiographicMaterial(film, shell);
    this.owned.push(wall);
    this.add(new Mesh(geometry, wall));

    if (layers.length > 0) {
      const material = new RadiographicMaterial(film, { base: 0.03, rim: 0.42, ...inner });
      this.owned.push(material);
      for (const size of layers) {
        const layer = new Mesh(geometry, material);
        layer.scale.setScalar(size);
        this.inner.push(layer);
        this.add(layer);
      }
    }
    if (core > 0) {
      const ball = new SphereGeometry(core, 24, 16);
      this.coreMaterial = new RadiographicMaterial(film, {
        base: 0.24,
        rim: 0.6,
        power: 1.6,
        pigment: true,
      });
      this.owned.push(ball, this.coreMaterial);
      const center = new Mesh(ball, this.coreMaterial);
      center.renderOrder = 1; // después de todas las paredes
      this.add(center);
    }
  }

  /** Tiñe solo el centro, de 0 a 1. Úsalo para una cosa a la vez: si todo está teñido, nada lo está. */
  setDye(amount: number): void {
    if (this.coreMaterial) this.coreMaterial.dye = amount;
  }

  /** Cuántas capas interiores se ven, de la más grande a la más chica. Para la calidad. */
  setLayers(count: number): void {
    this.inner.forEach((layer, i) => (layer.visible = i < count));
  }

  override dispose(): void {
    for (const resource of this.owned) resource.dispose();
    this.removeFromParent();
    super.dispose();
  }
}

/** Un cuarto de la medida más angosta, de lado a lado: se ve y no llena el cuerpo. */
function defaultCore(geometry: BufferGeometry): number {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const size = geometry.boundingBox?.getSize(new Vector3()) ?? new Vector3();
  return Math.min(size.x, size.y, size.z) / 8;
}
