import { RIGID_MATERIALS, type RigidMaterialId } from '@placa/physics';
import { createRng } from '@placa/core';
import { describe, expect, it } from 'vitest';
import {
  dropFromAbove,
  nextKind,
  strikeTone,
  throwAt,
  TRAY,
} from '../apps/suite/src/labs/cuerpos/rules.js';

const FLIGHT = 0.45;
const G = 9.81;

describe('laboratorio de cuerpos', () => {
  it('el lanzamiento llega al punto tocado según la parábola exacta', () => {
    const { position, velocity } = throwAt([0.4, -0.3], [0.6, 0.8], 0.2);
    const at = (i: number): number => position[i] + velocity[i] * FLIGHT;
    expect(at(0)).toBeCloseTo(0.4, 10);
    expect(at(1) - (G * FLIGHT ** 2) / 2).toBeCloseTo(0.2, 10);
    expect(at(2)).toBeCloseTo(-0.3, 10);
  });

  it('nada sale ni apunta fuera de la bandeja', () => {
    const rng = createRng(3);
    for (let i = 0; i < 100; i++) {
      const { position } = throwAt([9, -9], [1, 0], 0.34);
      const fall = dropFromAbove(0.34, rng).position;
      for (const v of [position[0], position[2], fall[0], fall[2]]) {
        expect(Math.abs(v)).toBeLessThan(TRAY - 0.34);
      }
    }
  });

  it('el surtido recorre todas las formas y materiales', () => {
    const rng = createRng(1);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const { shape, material } = nextKind(
        { shape: 'mix', material: 'mix', size: 0.2, offset: 40 },
        rng,
      );
      seen.add(shape).add(material);
    }
    expect(seen.size).toBe(4 + Object.keys(RIGID_MATERIALS).length);
  });

  it('lo pesado suena más grave y más fuerte, y cada material tiene su voz', () => {
    const light = strikeTone('wood', 2, 3);
    const heavy = strikeTone('wood', 200, 3);
    expect(heavy.frequency).toBeLessThan(light.frequency);
    expect(heavy.velocity).toBeGreaterThan(light.velocity ?? 1);
    const ids = Object.keys(RIGID_MATERIALS) as RigidMaterialId[];
    expect(new Set(ids.map((id) => strikeTone(id, 20, 3).frequency)).size).toBe(ids.length);
  });
});
