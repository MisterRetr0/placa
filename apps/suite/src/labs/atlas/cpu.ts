/**
 * El mapa en el procesador: la referencia, `DoublePendulumField`, pintada en una textura : )
 *
 * Es el respaldo cuando no hay WebGPU. Aquí se calculan uno tras otro en un solo
 * hilo, así que son muchos menos :C
 */
import { DoublePendulumField, WHOLE_MAP, wrapAngle, type AngleWindow } from '@placa/physics';
import { DataTexture, LinearFilter, RGFormat } from 'three';
import { LAMP, pendulumLight, RELIEF, type Atlas } from './field.js';
import type { FieldPlan } from './rules.js';

export function createCpuAtlas(firstPlan: FieldPlan, firstWindow: AngleWindow = WHOLE_MAP): Atlas {
  let plan = firstPlan;
  let window = firstWindow;
  let field = new DoublePendulumField(plan.side, window);
  let light = new Float32Array(field.count);
  let texture = paper(plan.side);
  let pending = 0;
  chase(1);

  function paper(side: number): DataTexture {
    const picture = new DataTexture(new Uint8Array(side * side * 2), side, side, RGFormat);
    picture.magFilter = picture.minFilter = LinearFilter;
    picture.unpackAlignment = 1;
    return picture;
  }

  /** Acerca la luz de cada píxel a la de su péndulo. */
  function chase(follow: number): void {
    const { state } = field;
    for (let i = 0; i < light.length; i++) {
      light[i] += (pendulumLight(state[i * 4], state[i * 4 + 1]) - light[i]) * follow;
    }
  }

  /** Las mismas dos cifras que el sombreador `paint` de `gpu.ts`. */
  function paint(): void {
    const data = texture.image.data as Uint8Array;
    const { side } = plan;
    const last = side - 1;
    const scale = side * 0.5 * RELIEF;
    for (let y = 0, i = 0; y < side; y++) {
      const down = y > 0 ? -side : 0;
      const up = y < last ? side : 0;
      for (let x = 0; x < side; x++, i++) {
        const across = light[x < last ? i + 1 : i] - light[x > 0 ? i - 1 : i];
        const along = light[i + up] - light[i + down];
        const tilt = (across * LAMP[0] + along * LAMP[1]) * scale;
        data[i * 2] = light[i] * 255 + 0.5;
        data[i * 2 + 1] = (0.5 + (0.5 * tilt) / (1 + Math.abs(tilt))) * 255 + 0.5;
      }
    }
    texture.needsUpdate = true;
  }

  /** Suelta el mapa de ahora y deja en cada lugar la luz que ya tenía. */
  function begin(oldSide: number, old: AngleWindow): void {
    const before = light;
    const { side } = plan;
    if (side === oldSide) field.release(window);
    else {
      field = new DoublePendulumField(side, window);
      texture.dispose();
      texture = paper(side);
    }
    light = new Float32Array(field.count);
    const cell = (center: number, from: number, k: number): number => {
      const offset = ((k + 0.5) / side - 0.5) * window.span;
      const at = (wrapAngle(center - from) + offset) / old.span + 0.5;
      return Math.min(oldSide - 1, Math.floor(Math.max(0, at) * oldSide));
    };
    for (let y = 0, i = 0; y < side; y++) {
      const row = cell(window.b, old.b, y) * oldSide;
      for (let x = 0; x < side; x++, i++) light[i] = before[row + cell(window.a, old.a, x)];
    }
    pending = 0;
  }

  return {
    backend: 'cpu',
    get plan() {
      return plan;
    },
    get texture() {
      return texture;
    },
    release(next) {
      const old = window;
      window = next;
      begin(plan.side, old);
    },
    resize(next) {
      const { side } = plan;
      plan = next;
      begin(side, window);
    },
    step(steps) {
      pending += steps;
    },
    draw(follow) {
      for (; pending > 0; pending--) field.step(plan.dt);
      if (follow > 0) chase(follow);
      paint();
    },
    read: () => Promise.resolve(field.state.slice()),
    dispose() {
      texture.dispose();
    },
  };
}
