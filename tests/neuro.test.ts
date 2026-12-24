/** Contra fórmulas exactas, que para eso existen : ) */
import { createRng, sweep, toCsv } from '@placa/core';
import { Kuramoto, LifNetwork, lifRate } from '@placa/neuro';
import { describe, expect, it } from 'vitest';

describe('neurona LIF', () => {
  it.each([18, 25, 40])('con entrada de %i mV dispara a la frecuencia teórica', (drive) => {
    const net = new LifNetwork(1);
    net.drive.fill(drive);
    for (let i = 0; i < 5 / 1e-5; i++) net.step(1e-5);
    const { rate } = net.measure();
    console.info(`LIF ${drive} mV: ${rate.toFixed(1)} Hz, teoría ${lifRate(drive).toFixed(1)} Hz`);
    expect(Math.abs(rate / lifRate(drive) - 1)).toBeLessThan(0.02);
  });

  it('calla si la entrada no alcanza el umbral', () => {
    const net = new LifNetwork(3);
    net.drive.fill(14.9);
    for (let i = 0; i < 20000; i++) net.step(1e-4);
    expect(net.spikes).toBe(0);
  });

  it('un disparo se propaga por una sinapsis fuerte', () => {
    const net = new LifNetwork(2);
    net.drive[0] = 30;
    net.weights[1 * 2 + 0] = 20;
    let relayed = 0;
    for (let i = 0; i < 5000; i++) {
      net.step(1e-4);
      if (net.fired.includes(1)) relayed++;
    }
    expect(relayed).toBeGreaterThan(5);
  });
});

describe('Kuramoto', () => {
  it('pasa del desorden a la sincronía donde dice la teoría', () => {
    const settle = (coupling: number) => {
      const k = new Kuramoto(3000, coupling, 1, createRng(2));
      for (let i = 0; i < 2000; i++) k.step(0.02);
      k.settle();
      for (let i = 0; i < 1500; i++) k.step(0.02);
      return k.measure().order;
    };
    const below = settle(1);
    const above = settle(4);
    const theory = Math.sqrt(1 - 2 / 4);
    console.info(
      `Kuramoto: K=1 r=${below.toFixed(3)}; K=4 r=${above.toFixed(3)}, teoría ${theory.toFixed(3)}`,
    );
    expect(below).toBeLessThan(0.15);
    expect(Math.abs(above - theory)).toBeLessThan(0.03);
  });
});

describe('barridos', () => {
  it('recorre todas las combinaciones y sale en CSV', () => {
    const rows = sweep({
      grid: { x: [1, 2], y: [10, 20, 30] },
      create: ({ x, y }) => {
        let t = 0;
        return { step: (dt) => (t += dt), measure: () => ({ total: x * y + t }) };
      },
      dt: 1,
      steps: 2,
    });
    const csv = toCsv(rows).trim().split('\n');
    expect(csv).toHaveLength(7);
    expect(csv[0]).toBe('x,y,total');
    expect(csv[6]).toBe('2,30,62');
  });
});
