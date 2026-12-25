/**
 * La arena en el procesador: la referencia, y el respaldo si no hay WebGPU : )
 *
 * El movimiento es el de `@placa/physics`; aquí solo se pinta cada grano en una textura.
 */
import { FLIGHT, SAND_STEP, type Cymatics } from '@placa/physics';
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGFormat,
  UnsignedByteType,
} from 'three';
import { BINS, type Grains, type GrainStats } from './grains.js';
import { grainInk, type GrainPlan } from './rules.js';

export function createCpuGrains(model: Cymatics, plan: GrainPlan): Grains {
  let pending = 0;
  let stale = true;
  let ink = 0;
  let texture: DataTexture;

  function paper(next: GrainPlan): void {
    ink = grainInk(next) * 255;
    texture = new DataTexture(
      new Uint8Array(next.side * next.side * 2),
      next.side,
      next.side,
      RGFormat,
      UnsignedByteType,
    );
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    stale = true;
  }

  /** Reparte cada grano entre los cuatro píxeles que lo rodean: así se mueve sin saltos. */
  function paint(): void {
    const data = texture.image.data as Uint8Array;
    const side = texture.image.width;
    const { u, v, fromU, fromV, count, clock } = model.sand;
    data.fill(0);
    for (let i = 0; i < count; i++) {
      const flying = u[i] !== fromU[i] || v[i] !== fromV[i];
      const t = flying ? ((clock + i) % FLIGHT) / FLIGHT : 1;
      const x = (fromU[i] + (u[i] - fromU[i]) * t) * side - 0.5;
      const y = (fromV[i] + (v[i] - fromV[i]) * t) * side - 0.5;
      const column = Math.floor(x);
      const row = Math.floor(y);
      const fx = x - column;
      const fy = y - row;
      const channel = flying ? 1 : 0;
      for (let k = 0; k < 4; k++) {
        const px = column + (k & 1);
        const py = row + (k >> 1);
        if (px < 0 || py < 0 || px >= side || py >= side) continue;
        const at = (py * side + px) * 2 + channel;
        const share = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
        data[at] = Math.min(255, data[at] + ink * share);
      }
    }
    texture.needsUpdate = true;
  }

  model.resize(plan.count);
  paper(plan);

  return {
    backend: 'cpu',
    get count() {
      return model.sand.count;
    },
    get texture() {
      return texture;
    },
    step(steps) {
      pending += steps;
    },
    setPlate() {
      // El modelo ya lo sabe: es el mismo que resolvió la placa : )
    },
    resize(next) {
      if (next.count !== model.sand.count) model.resize(next.count);
      if (next.side !== texture.image.width) {
        texture.dispose();
        paper(next);
      }
      ink = grainInk(next) * 255;
      stale = true;
    },
    scatter() {
      model.sand.scatter();
      stale = true;
    },
    draw() {
      if (pending === 0 && !stale) return;
      for (; pending > 0; pending--) model.step(SAND_STEP);
      stale = false;
      paint();
    },
    measure() {
      const { sand, plate } = model;
      const histogram = new Array<number>(BINS).fill(0);
      let sum = 0;
      for (let i = 0; i < sand.count; i++) {
        const amplitude = Math.abs(plate.sample(sand.u[i], sand.v[i]));
        sum += amplitude;
        histogram[Math.min(BINS - 1, Math.floor(amplitude * BINS))] += 1;
      }
      const stats: GrainStats = { amplitude: sum / Math.max(1, sand.count), histogram };
      return Promise.resolve(stats);
    },
    dispose() {
      texture.dispose();
    },
  };
}
