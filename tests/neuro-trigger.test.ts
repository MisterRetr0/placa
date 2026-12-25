/** El puente: algo cruza un umbral en otro lado y aquí una neurona se entera :D */
import type { Trigger, TriggerSink } from '@placa/core';
import { LIF_DEFAULTS, LifNetwork, TriggerInput } from '@placa/neuro';
import { PendulumArray } from '@placa/physics';
import { describe, expect, it } from 'vitest';

const trigger = (source: string, strength: number, time = 0): Trigger => ({
  source,
  strength,
  time,
});

describe('puente de disparadores', () => {
  it('un disparador flojo salta y se fuga como dice la exponencial', () => {
    const net = new LifNetwork(1);
    const input = new TriggerInput(net, 20);
    input.receive(trigger('grano', 0.5));
    net.step(1e-3);
    expect(net.voltage[0]).toBeCloseTo(LIF_DEFAULTS.rest + 10, 12);
    for (let i = 0; i < 20; i++) net.step(1e-3);
    expect(net.voltage[0]).toBeCloseTo(LIF_DEFAULTS.rest + 10 / Math.E, 10);
    expect(net.spikes).toBe(0);
  });

  it('dos flojos solo disparan si llegan más juntos que el límite exacto', () => {
    // Dos saltos de a mV separados Δt cruzan si a·(1 + e^(-Δt/τ)) ≥ hueco.
    const jump = 10;
    const gap = LIF_DEFAULTS.threshold - LIF_DEFAULTS.rest;
    const limit = -LIF_DEFAULTS.tau * Math.log(gap / jump - 1);
    const dt = 1e-5;
    const fires = (steps: number) => {
      const net = new LifNetwork(1);
      const input = new TriggerInput(net, jump);
      input.receive(trigger('a', 1));
      for (let i = 0; i < steps; i++) net.step(dt);
      input.receive(trigger('a', 1));
      net.step(dt);
      return net.spikes === 1;
    };
    let last = 1;
    while (fires(last + 1)) last++;
    console.info(
      `Coincidencia: ${(last * dt * 1e3).toFixed(2)} ms, teoría ${(limit * 1e3).toFixed(3)} ms`,
    );
    expect(Math.abs(last * dt - limit)).toBeLessThanOrEqual(dt);
  });

  it('cada fuente llega siempre a la misma neurona, o a las que se le asignen', () => {
    const net = new LifNetwork(50);
    const input = new TriggerInput(net, 5);
    const hit = (source: string) => {
      net.voltage.fill(LIF_DEFAULTS.rest);
      input.receive(trigger(source, 1));
      net.step(1e-4);
      return [...net.voltage.keys()].filter((i) => net.voltage[i] > LIF_DEFAULTS.rest + 1);
    };
    expect(hit('péndulo 7')).toHaveLength(1);
    expect(hit('péndulo 7')).toEqual(hit('péndulo 7'));
    const reached = new Set(Array.from({ length: 200 }, (_, i) => hit(`péndulo ${i}`)[0]));
    expect(reached.size).toBeGreaterThan(40);
    input.connect('rueda', [3, 8]);
    expect(hit('rueda')).toEqual([3, 8]);
    input.connect('muda', []);
    expect(hit('muda')).toEqual([]);
    expect(() => input.connect('lejos', [50])).toThrow(RangeError);
  });

  it('una fuerza fuera de 0 a 1 se recorta y un NaN no envenena la red', () => {
    const net = new LifNetwork(1);
    const input: TriggerSink = new TriggerInput(net, 10);
    input.receive(trigger('x', 7));
    input.receive(trigger('x', NaN));
    input.receive(trigger('x', -3));
    net.step(1e-3);
    expect(net.voltage[0]).toBeCloseTo(LIF_DEFAULTS.rest + 10, 12);
  });

  it('un péndulo que cruza dispara su neurona, sin que ningún paquete conozca al otro', () => {
    const pendulums = new PendulumArray(5);
    const net = new LifNetwork(5);
    const input = new TriggerInput(net, 40);
    let time = 0;
    for (let i = 0; i < 5; i++) input.connect(`péndulo ${i}`, [i]);
    pendulums.onCross = (i, speed) => input.receive(trigger(`péndulo ${i}`, speed / 2, time));
    pendulums.release(0.6);
    const spikes = new Array<number>(5).fill(0);
    const crossings = new Array<number>(5).fill(0);
    const relay = pendulums.onCross;
    pendulums.onCross = (i, speed) => {
      crossings[i]++;
      relay(i, speed);
    };
    const dt = 1 / 240;
    for (let step = 0; step < 240 * 20; step++) {
      time = step * dt;
      pendulums.step(dt);
      // La neurona usa pasos más finos dentro del mismo tiempo : )
      for (let k = 0; k < 4; k++) {
        net.step(dt / 4);
        for (let f = 0; f < net.firedCount; f++) spikes[net.fired[f]]++;
      }
    }
    expect(crossings.every((c) => c > 20)).toBe(true);
    expect(spikes).toEqual(crossings);
  });
});
