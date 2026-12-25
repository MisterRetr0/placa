import { createRng, FixedStepper } from '@placa/core';
import { describe, expect, it } from 'vitest';
import { FlashLimiter } from '../apps/suite/src/flash.js';
import { Vessel } from '../apps/suite/src/labs/frasco/vessel.js';

/** El mayor número de encendidos que caben en un segundo real. */
function worstSecond(times: readonly number[]): number {
  return Math.max(0, ...times.map((t) => times.filter((u) => u >= t && u < t + 1).length));
}

describe('destellos', () => {
  it.each([0.2, 1, 2])('no pasan de tres por segundo con el tiempo a %s×', (rate) => {
    const vessel = new Vessel(createRng(7));
    const stepper = new FixedStepper(1 / 240);
    const limiter = new FlashLimiter();
    const flashes: number[] = [];
    let now = 0; // s reales
    vessel.onContact = (_ball, _surface, speed) => {
      if (speed > 0.5 && limiter.allow(now)) flashes.push(now);
    };
    for (let frame = 0; frame < 60 * 120; frame++) {
      now = frame / 60;
      stepper.advance(rate / 60, (h) => vessel.step(h));
    }
    expect(flashes.length).toBeGreaterThan(0);
    expect(worstSecond(flashes)).toBeLessThanOrEqual(3);
  });
});
