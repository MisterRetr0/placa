/** El frasco de la suite contra las leyes de conservación : ) */
import { createRng } from '@placa/core';
import { describe, expect, it } from 'vitest';
import { Vessel } from '../apps/suite/src/labs/frasco/vessel.ts';

const DT = 1 / 240;

describe('frasco', () => {
  it('conserva la energía durante un minuto con choques', () => {
    const vessel = new Vessel(createRng(7));
    let hits = 0;
    vessel.onContact = () => hits++;
    const start = vessel.measure().energy;
    let worst = 0;
    for (let i = 0; i < 60 / DT; i++) {
      vessel.step(DT);
      worst = Math.max(worst, Math.abs(vessel.measure().energy / start - 1));
    }
    expect(hits).toBeGreaterThan(50);
    expect(worst).toBeLessThan(1e-4);
    for (const { position } of vessel.balls) {
      expect(Math.hypot(...position)).toBeLessThan(vessel.wall);
    }
  });

  it('un choque entre dos conserva el momento y la energía cinética', () => {
    const vessel = new Vessel(createRng(1), { count: 2, core: 0, wall: 100, pull: 0 });
    const [a, b] = vessel.balls;
    a.position.splice(0, 3, -1, 0.1, 0);
    a.velocity.splice(0, 3, 2, 0, 0);
    b.position.splice(0, 3, 1, 0, 0);
    b.velocity.splice(0, 3, -1, 0, 0);
    const momentum = () =>
      [0, 1, 2].map((k) => a.mass * a.velocity[k] + b.mass * b.velocity[k]) as number[];
    const [before, energy] = [momentum(), vessel.measure().energy];
    let hits = 0;
    vessel.onContact = () => hits++;
    for (let i = 0; i < 2 / DT; i++) vessel.step(DT);
    expect(hits).toBe(2); // uno por cada esfera, una sola vez
    momentum().forEach((p, k) => expect(p).toBeCloseTo(before[k], 12));
    expect(vessel.measure().energy).toBeCloseTo(energy, 12);
  });
});
