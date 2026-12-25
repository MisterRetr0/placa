/** La plasticidad contra su curva teórica, con disparos de verdad en la red : ) */
import { createRng } from '@placa/core';
import { LifNetwork, STDP_DEFAULTS, Stdp, stdpWindow } from '@placa/neuro';
import { describe, expect, it } from 'vitest';

/** Mucho más que los 15 mV que faltan para el umbral: dispara seguro. */
const KICK = 100;
const MAX = 1;

describe('ventana STDP', () => {
  it('vale lo publicado: A₊ = 0.005, A₋/A₊ = 1.05 y τ = 20 ms', () => {
    expect(stdpWindow(1e-12)).toBeCloseTo(0.005, 10);
    // En el artículo, llegar a la vez debilita.
    expect(stdpWindow(0)).toBeCloseTo(-0.00525, 12);
    expect(stdpWindow(0.02)).toBeCloseTo(0.005 / Math.E, 12);
    expect(stdpWindow(-0.02)).toBeCloseTo(-0.00525 / Math.E, 12);
  });

  it('dos neuronas que disparan con Δt cambian su conexión según la curva', () => {
    const dt = 1e-3;
    let worst = 0;
    for (let lag = -100; lag <= 100; lag++) {
      const net = new LifNetwork(2);
      const link = 1 * 2 + 0; // de la 0 a la 1
      net.weights[link] = 0.5;
      const stdp = new Stdp(net, MAX);
      const pre = Math.max(0, -lag);
      const post = pre + lag;
      for (let i = 0; i <= Math.max(pre, post); i++) {
        if (i === pre) net.inject(0, KICK);
        if (i === post) net.inject(1, KICK);
        net.step(dt);
        stdp.step(dt);
      }
      expect(net.spikes).toBe(2);
      const change = (net.weights[link] - 0.5) / MAX;
      worst = Math.max(worst, Math.abs(change - stdpWindow(lag * dt)));
    }
    console.info(`STDP, un par: error máximo ${worst.toExponential(1)} de un pico de 5e-3`);
    // Los pesos son Float32: medio último dígito cerca de 0.5 son 3e-8.
    expect(worst).toBeLessThan(1e-7);
  });

  it('con trenes al azar suma todos los pares, uno por uno', () => {
    const dt = 1e-3;
    const n = 4;
    const rng = createRng(7);
    const net = new LifNetwork(n);
    // Un tope enorme en relación con cada cambio: aquí no se recorta nada.
    const settings = { ...STDP_DEFAULTS, tauMinus: 0.034 };
    net.weights.fill(0.5);
    const stdp = new Stdp(net, MAX, settings);
    const times: number[][] = Array.from({ length: n }, () => []);
    for (let step = 0; step < 2000; step++) {
      for (let i = 0; i < n; i++) if (rng() < 0.01) net.inject(i, KICK);
      net.step(dt);
      stdp.step(dt);
      for (let k = 0; k < net.firedCount; k++) times[net.fired[k]].push(step * dt);
    }
    let worst = 0;
    let largest = 0;
    for (let to = 0; to < n; to++) {
      for (let from = 0; from < n; from++) {
        let expected = 0;
        if (to !== from) {
          for (const b of times[to]) for (const a of times[from]) expected += pair(b - a);
        }
        const change = net.weights[to * n + from] - 0.5;
        worst = Math.max(worst, Math.abs(change - expected));
        largest = Math.max(largest, Math.abs(expected));
      }
    }
    // Restar tiempos deja polvo de 1e-16: el empate se decide redondeando al paso.
    function pair(gap: number): number {
      return stdpWindow(Math.round(gap / dt) * dt, settings);
    }
    console.info(
      `STDP, trenes: ${net.spikes} disparos, error ${worst.toExponential(1)} de ${largest.toFixed(3)}`,
    );
    expect(net.spikes).toBeGreaterThan(50);
    expect(largest).toBeLessThan(0.45); // sin tocar los topes
    expect(worst).toBeLessThan(5e-6);
  });

  it('respeta los topes y no toca lo que no existe ni lo que inhibe', () => {
    const net = new LifNetwork(3);
    const grows = 1 * 3 + 0;
    const shrinks = 0 * 3 + 1;
    const inhibits = 2 * 3 + 0;
    net.weights[grows] = 0.99;
    net.weights[shrinks] = 0.01;
    net.weights[inhibits] = -0.5;
    const stdp = new Stdp(net, MAX);
    for (let i = 0; i < 2000; i++) {
      if (i % 50 === 0) net.inject(0, KICK);
      if (i % 50 === 5) net.inject(1, KICK);
      if (i % 50 === 6) net.inject(2, KICK);
      net.step(1e-3);
      stdp.step(1e-3);
    }
    expect(net.weights[grows]).toBe(MAX);
    expect(net.weights[shrinks]).toBe(0);
    expect(net.weights[inhibits]).toBe(-0.5);
    expect(net.weights[2 * 3 + 1]).toBe(0);
  });

  it('rechaza constantes sin sentido', () => {
    const net = new LifNetwork(1);
    expect(() => new Stdp(net, 0)).toThrow(RangeError);
    expect(() => new Stdp(net, 1, { ...STDP_DEFAULTS, tauPlus: 0 })).toThrow(RangeError);
  });
});
