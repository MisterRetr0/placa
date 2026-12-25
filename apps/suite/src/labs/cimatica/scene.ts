/**
 * La placa, su apoyo y la arena : )
 *
 * El modelo es de `@placa/physics`. La arena la mueve WebGPU si se puede y, si no, el propio
 * modelo en el procesador; la escena no nota la diferencia.
 */
import { FixedStepper } from '@placa/core';
import { Cymatics, PLATE_SIDE, SAND_STEP, sandOrder } from '@placa/physics';
import type { Compute, QualityLevel } from '@placa/render';
import { CapsuleGeometry, Plane, Vector3 } from 'three';
import type { LabContext, LabInstance } from '../../lab.js';
import { createCpuGrains } from './cpu.js';
import { createGpuGrains } from './gpu.js';
import type { Grains } from './grains.js';
import { GRAINS, grainsText, modeText, RANGES, SIDE, toneLevel } from './rules.js';
import { createSlab } from './slab.js';

/** Pasos ya dados al abrir: un cuarto de segundo, con la figura apenas insinuada. */
const HEAD_START = 30;
/** Pasos que se adelantan si WebGPU se pierde y la arena vuelve a caer. */
const CATCH_UP = 480;
/** Cada cuántos segundos se mide la arena. */
const MEASURE_EVERY = 0.4;
/** Unidades de la escena por milímetro de grosor: exagerado para que se note. */
const THICKNESS = 0.07;
const ROD = { radius: 0.11, length: 0.62 };

const isSetting = (id: string): id is keyof Cymatics['settings'] =>
  id === 'frequency' ||
  id === 'force' ||
  id === 'thickness' ||
  id === 'driverX' ||
  id === 'driverY';

export async function createCymatics(context: LabContext): Promise<LabInstance> {
  const { stage, sound, values, rng, signal } = context;
  const compute = await context.compute();
  const model = new Cymatics(
    {
      frequency: Number(values['frequency']),
      force: Number(values['force']),
      thickness: Number(values['thickness']),
      driverX: Number(values['driverX']),
      driverY: Number(values['driverY']),
    },
    0,
    rng,
  );
  const { plate, settings } = model;
  let level: QualityLevel = 'medium';

  // ── Arena ────────────────────────────────────────────────────────────────────
  let device: Compute | undefined = signal.aborted ? undefined : compute;
  if (signal.aborted) compute?.dispose();
  let grains: Grains = pour();
  /** El nivel de verdad llega con el primer `onQuality`, justo después de crear. */
  let opening = true;

  function pour(): Grains {
    if (device) {
      try {
        return createGpuGrains({
          device: device.device,
          plan: GRAINS.webgpu[level],
          field: plate.field,
          drive: model.drive,
          rng,
        });
      } catch (error) {
        console.warn('La arena sigue en el procesador:', error);
        device.dispose();
        device = undefined;
      }
    }
    return createCpuGrains(model, GRAINS.cpu[level]);
  }

  // ── Placa y apoyo ────────────────────────────────────────────────────────────
  const slab = createSlab(stage, plate.size);
  const rodShape = new CapsuleGeometry(ROD.radius, ROD.length, 8, 32);
  const rod = stage.createBody({
    geometry: rodShape,
    shell: { base: 0.05, rim: 0.8, power: 2.6 },
    layers: [0.6],
    core: ROD.radius * 0.62,
  });
  stage.add(slab.group, rod);
  const attractors = [{ at: rod, radius: 0.5, depth: 0.9 }];
  const plane = new Plane(new Vector3(0, 1, 0), 0);
  const touched = new Vector3();

  /** Lleva a la escena lo que dicen los mandos. */
  function apply(): void {
    slab.setField(plate.field);
    slab.setThickness(settings.thickness * THICKNESS);
    slab.setStrength(Math.sqrt(model.drive));
    slab.setGrains(grains.texture);
    // Solo se tiñe el apoyo: dónde empuja y con cuánta fuerza.
    rod.setDye(settings.force > 0 ? 0.35 + 0.65 * model.drive : 0);
  }

  function lean(): void {
    const u = settings.driverX / PLATE_SIDE + 0.5;
    const v = settings.driverY / PLATE_SIDE + 0.5;
    rod.position.set(
      (u - 0.5) * SIDE,
      slab.under(u, v) - ROD.length / 2 - ROD.radius,
      (v - 0.5) * SIDE,
    );
  }

  // ── Sonido: el tono que mueve la placa ───────────────────────────────────────
  const voice = sound.voice({ frequency: settings.frequency, level: 0 });
  /** Si hubo `update` desde el último cuadro: sin él hay pausa y el tono calla. */
  let running = false;

  // ── Medidas ──────────────────────────────────────────────────────────────────
  let order = 0;
  let measured = -Infinity;
  let disposed = false;
  function measure(now: number): void {
    if (now - measured < MEASURE_EVERY) return;
    measured = now;
    const source = grains;
    const whole = plate.meanAmplitude();
    source.measure().then(
      ({ amplitude }) => {
        if (source === grains) order = sandOrder(amplitude, whole);
      },
      () => undefined, // se perdió el dispositivo a media medida: ya viene el respaldo
    );
  }

  const stepper = new FixedStepper(SAND_STEP, 24);
  const tick = (): void => grains.step(1);

  device?.onLost(() => {
    if (disposed) return;
    device = undefined;
    grains.dispose();
    grains = pour();
    grains.step(CATCH_UP);
    slab.setGrains(grains.texture);
  });

  apply();
  slab.ease(Infinity);
  slab.sway(0.3);
  lean();
  let last = performance.now() / 1000;

  return {
    update(dt) {
      stepper.advance(dt, tick);
      if (!stage.reducedMotion) slab.sway(dt);
      running = true;
    },
    draw() {
      const now = performance.now() / 1000;
      slab.ease(Math.min(0.1, now - last));
      last = now;
      lean();
      grains.draw();
      measure(now);
      const { frequency, force } = settings;
      voice.set(frequency, running ? toneLevel(frequency, force) : 0);
      running = false;
    },
    readouts: () => [
      { id: 'mode', label: 'Modo dominante', value: 0, text: modeText(plate.dominant) },
      { id: 'order', label: 'Orden de la arena', value: order * 100, unit: '%', digits: 0 },
      {
        id: 'grains',
        label: 'Granos',
        value: grains.count,
        text: grainsText(grains.count, grains.backend),
      },
    ],
    onParam(id, value) {
      if (!isSetting(id)) return;
      model.set({ [id]: Number(value) });
      grains.setPlate(plate.field, model.drive);
      apply();
    },
    onAction(id) {
      if (id === 'scatter') grains.scatter();
    },
    onTap(ray) {
      if (!ray.intersectPlane(plane, touched)) return;
      const x = (touched.x / SIDE) * PLATE_SIDE;
      const y = (touched.z / SIDE) * PLATE_SIDE;
      const { max } = RANGES.driver;
      if (Math.abs(x) > max || Math.abs(y) > max) return;
      context.setParam('driverX', x);
      context.setParam('driverY', y);
    },
    attractors: () => attractors,
    onQuality({ layers }, next) {
      rod.setLayers(layers);
      if (next === level && !opening) return;
      level = next;
      grains.resize(GRAINS[grains.backend][level]);
      if (opening) {
        opening = false;
        grains.scatter();
        grains.step(HEAD_START);
      }
      slab.setGrains(grains.texture);
    },
    stats: () => ({
      particles: grains.count,
      webgpu: Number(grains.backend === 'webgpu'),
      order,
    }),
    dispose() {
      disposed = true;
      voice.stop();
      grains.dispose();
      device?.dispose();
      slab.dispose();
      rod.dispose();
      rodShape.dispose();
    },
  };
}
