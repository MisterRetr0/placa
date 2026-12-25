/**
 * Corre la misma arena en WebGPU y en el procesador y devuelve lo que midió cada una : )
 *
 * No lo carga la suite: lo pide `scripts/compare-cimatica.mjs`, que decide si se parecen.
 */
import { createRng } from '@placa/core';
import { Cymatics, sandOrder, type CymaticsSettings } from '@placa/physics';
import { openCompute } from '@placa/render';
import { createCpuGrains } from './cpu.js';
import { createGpuGrains } from './gpu.js';
import type { Grains } from './grains.js';

export interface Checkpoint {
  readonly steps: number;
  readonly order: number;
  readonly histogram: readonly number[];
}

export interface Comparison {
  readonly gpu: readonly Checkpoint[];
  readonly cpu: readonly Checkpoint[];
  /** Otra corrida en CPU con otra semilla: cuánto difieren dos corridas correctas. */
  readonly control: readonly Checkpoint[];
  /** Amplitud media de toda la placa, para pasar de amplitud a orden. */
  readonly whole: number;
}

/** Pasos por cuadro: el largo de cada tanda no debe cambiar el resultado. */
const BATCHES = [1, 2, 5, 13];

export async function compare(
  settings: CymaticsSettings,
  count: number,
  checkpoints: readonly number[],
): Promise<Comparison> {
  const compute = await openCompute();
  if (!compute) throw new Error('Aquí no hay WebGPU');
  const failures: string[] = [];
  compute.onLost(() => failures.push('se perdió el dispositivo'));
  const plan = { count, side: 256 };

  async function run(grains: Grains, whole: number): Promise<Checkpoint[]> {
    const rows: Checkpoint[] = [];
    let done = 0;
    let turn = 0;
    for (const steps of checkpoints) {
      while (done < steps) {
        const batch = Math.min(BATCHES[turn++ % BATCHES.length], steps - done);
        grains.step(batch);
        grains.draw();
        done += batch;
      }
      const { amplitude, histogram } = await grains.measure();
      rows.push({ steps, order: sandOrder(amplitude, whole), histogram });
    }
    grains.dispose();
    return rows;
  }
  const onCpu = (seed: number): Promise<Checkpoint[]> => {
    const model = new Cymatics(settings, 0, createRng(seed));
    return run(createCpuGrains(model, plan), model.plate.meanAmplitude());
  };

  const { plate, drive } = new Cymatics(settings, 0, createRng(1));
  const { device } = compute;
  const grains = createGpuGrains({ device, plan, field: plate.field, drive, rng: createRng(1) });
  const whole = plate.meanAmplitude();
  const gpu = await run(grains, whole);
  compute.dispose();
  if (failures.length > 0) throw new Error(failures.join(', '));
  return { gpu, cpu: await onCpu(1), control: await onCpu(2), whole };
}
