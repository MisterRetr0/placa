/**
 * Suelta el mismo mapa en WebGPU y en el procesador y mide cuánto se separan : )
 *
 * No lo carga la suite: lo pide `scripts/compare-atlas.mjs`, que decide si se parecen.
 */
import { DoublePendulumField, fieldDrift, wrapAngle, type AngleWindow } from '@placa/physics';
import { openCompute } from '@placa/render';
import { pendulumLight } from './field.js';
import { createGpuAtlas } from './gpu.js';
import { apart } from './rules.js';

/** Qué tan lejos queda un mapa del de referencia, péndulo a péndulo, en radianes. */
export interface Gap {
  readonly median: number;
  readonly p99: number;
  /** Fracción de péndulos a menos de 0.01 rad de su referencia. */
  readonly together: number;
  /** Kolmogórov-Smirnov entre las distribuciones de luz: cómo se reparte el mapa. */
  readonly distance: number;
}

export interface Checkpoint {
  readonly steps: number;
  readonly gpu: Gap;
  /** La CPU contra sí misma, guardando cada paso con 32 bits. */
  readonly control: Gap;
  /** Deriva de la energía, en J/kg. */
  readonly gpuDrift: { mean: number; worst: number };
  readonly cpuDrift: { mean: number; worst: number };
}

type State = ArrayLike<number>;

function gap(state: State, reference: State): Gap {
  const count = reference.length / 4;
  const distances = new Float64Array(count);
  const lights = [new Float64Array(count), new Float64Array(count)];
  for (let i = 0, k = 0; i < count; i++, k += 4) {
    distances[i] = apart(state[k], state[k + 1], reference[k], reference[k + 1]);
    lights[0][i] = pendulumLight(state[k], state[k + 1]);
    lights[1][i] = pendulumLight(reference[k], reference[k + 1]);
  }
  distances.sort();
  for (const list of lights) list.sort();
  let distance = 0;
  for (let i = 0, j = 0; i < count && j < count;) {
    if (lights[0][i] <= lights[1][j]) i += 1;
    else j += 1;
    distance = Math.max(distance, Math.abs(i - j) / count);
  }
  return {
    median: distances[count >> 1],
    p99: distances[Math.floor(count * 0.99)],
    together: distances.filter((d) => d < 0.01).length / count,
    distance,
  };
}

/** Guarda el estado como lo haría la gráfica: con 32 bits. */
function round(state: Float64Array): void {
  for (let k = 0; k < state.length; k += 4) {
    state[k] = Math.fround(wrapAngle(state[k]));
    state[k + 1] = Math.fround(wrapAngle(state[k + 1]));
    state[k + 2] = Math.fround(state[k + 2]);
    state[k + 3] = Math.fround(state[k + 3]);
  }
}

export async function compare(
  window: AngleWindow,
  side: number,
  dt: number,
  checkpoints: readonly number[],
): Promise<Checkpoint[]> {
  const compute = await openCompute();
  if (!compute) throw new Error('Aquí no hay WebGPU');
  const failures: string[] = [];
  compute.onLost(() => failures.push('se perdió el dispositivo'));
  const atlas = createGpuAtlas(compute.device, { side, dt, rush: 1, reach: 1 }, window);
  const reference = new DoublePendulumField(side, window);
  const control = new DoublePendulumField(side, window);
  round(control.state);
  const rows: Checkpoint[] = [];
  let done = 0;
  for (const steps of checkpoints) {
    for (; done < steps; done++) {
      reference.step(dt);
      control.step(dt);
      round(control.state);
      atlas.step(1);
      // De a varios por tanda, como en la escena.
      if (done % 7 === 0) atlas.draw(0);
    }
    atlas.draw(0);
    const state = await atlas.read();
    rows.push({
      steps,
      gpu: gap(state, reference.state),
      control: gap(control.state, reference.state),
      gpuDrift: fieldDrift(state, side, window),
      cpuDrift: reference.energyDrift(),
    });
  }
  atlas.dispose();
  compute.dispose();
  if (failures.length > 0) throw new Error(failures.join(', '));
  return rows;
}
