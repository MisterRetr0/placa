/** Lo que un laboratorio 3D necesita leer de los modelos en cada cuadro : ) */
import { createRng } from '@placa/core';
import {
  ballLayout,
  fieldLayout,
  Kuramoto,
  LIF_DEFAULTS,
  LifNetwork,
  lifRate,
  Stdp,
} from '@placa/neuro';
import { describe, expect, it } from 'vitest';

const TAU = 2 * Math.PI;

describe('eventos de la red LIF', () => {
  it('lastSpike guarda la hora de cada disparo, separada por el periodo exacto', () => {
    const dt = 1e-5;
    const net = new LifNetwork(2);
    net.drive[0] = 25;
    expect(net.lastSpike[0]).toBe(-Infinity);
    const times: number[] = [];
    for (let i = 0; i < 1 / dt; i++) {
      net.step(dt);
      if (net.firedCount) times.push(net.lastSpike[0]);
    }
    const period = (times[times.length - 1] - times[0]) / (times.length - 1);
    // Umbral y descanso se redondean al paso: dos pasos de error como mucho.
    expect(Math.abs(period - 1 / lifRate(25))).toBeLessThan(2 * dt);
    expect(net.lastSpike[1]).toBe(-Infinity);
  });

  it('fired no deja restos del paso anterior ni cambia de arreglo', () => {
    const net = new LifNetwork(3);
    const buffer = net.fired;
    net.inject(2, 50);
    net.inject(0, 50);
    net.step(1e-3);
    expect(net.firedCount).toBe(2);
    expect([...net.fired]).toEqual([0, 2, -1]);
    net.step(1e-3);
    expect(net.firedCount).toBe(0);
    expect([...net.fired]).toEqual([-1, -1, -1]);
    expect(net.fired).toBe(buffer);
  });

  it('la misma semilla da la misma red, disparo por disparo', () => {
    const run = () => {
      const rng = createRng(11);
      const net = new LifNetwork(40);
      for (let i = 0; i < 40; i++) net.drive[i] = 12 + 10 * rng();
      for (let k = 0; k < 1600; k++) if (rng() < 0.1) net.weights[k] = 2 * rng();
      const stdp = new Stdp(net, 3);
      for (let i = 0; i < 3000; i++) {
        net.step(1e-3);
        stdp.step(1e-3);
      }
      return { spikes: net.spikes, last: [...net.lastSpike], weights: [...net.weights] };
    };
    const first = run();
    expect(first.spikes).toBeGreaterThan(100);
    expect(run()).toEqual(first);
  });

  it('un golpe durante el descanso se pierde, como el de una sinapsis', () => {
    const net = new LifNetwork(1);
    net.inject(0, 50);
    net.step(1e-3);
    net.inject(0, 50);
    net.step(1e-3);
    expect(net.spikes).toBe(1);
    for (let i = 0; i < 5; i++) net.step(1e-3);
    expect(net.spikes).toBe(1);
    expect(net.voltage[0]).toBeCloseTo(LIF_DEFAULTS.reset, 12);
  });
});

describe('Kuramoto para un campo de luciérnagas', () => {
  it('sin acoplamiento cada luciérnaga parpadea las veces que dice su ritmo', () => {
    const k = new Kuramoto(60, 0, 0.3, createRng(3), 5);
    const start = [...k.phase];
    const flashes = new Array<number>(60).fill(0);
    const dt = 1 / 240;
    const steps = 240 * 30;
    for (let i = 0; i < steps; i++) {
      k.step(dt);
      for (let f = 0; f < k.firedCount; f++) flashes[k.fired[f]]++;
    }
    let checked = 0;
    for (let i = 0; i < 60; i++) {
      if (k.frequency[i] <= 0) continue;
      checked++;
      expect(flashes[i]).toBe(Math.floor((start[i] + k.frequency[i] * steps * dt) / TAU));
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('el parámetro de orden corresponde a las fases que se ven, no a las de antes', () => {
    const k = new Kuramoto(200, 3, 1, createRng(5), 4);
    for (let i = 0; i < 300; i++) k.step(0.01);
    const x = k.phase.reduce((sum, p) => sum + Math.cos(p), 0) / 200;
    const y = k.phase.reduce((sum, p) => sum + Math.sin(p), 0) / 200;
    expect(k.order).toBeCloseTo(Math.hypot(x, y), 12);
    expect(Math.cos(k.mean) * k.order).toBeCloseTo(x, 12);
    expect(k.phase.every((p) => p >= 0 && p < TAU)).toBe(true);
  });

  it('el ritmo común solo hace girar el conjunto: la coherencia es la misma', () => {
    const still = new Kuramoto(100, 3, 0.5, createRng(9));
    const turning = new Kuramoto(100, 3, 0.5, createRng(9), 6);
    let worst = 0;
    for (let i = 0; i < 1000; i++) {
      still.step(0.01);
      turning.step(0.01);
      worst = Math.max(worst, Math.abs(still.order - turning.order));
    }
    console.info(`Kuramoto, marco giratorio: diferencia máxima ${worst.toExponential(1)}`);
    expect(worst).toBeLessThan(1e-9);
  });
});

describe('posiciones', () => {
  it('la bola es uniforme: mismos momentos que la integral exacta', () => {
    const n = 2000;
    const p = ballLayout(n, 2);
    expect(ballLayout(n, 2)).toEqual(p);
    const mean = [0, 0, 0];
    const square = [0, 0, 0];
    let inner = 0;
    for (let i = 0; i < n; i++) {
      let r2 = 0;
      for (let a = 0; a < 3; a++) {
        const v = p[3 * i + a];
        mean[a] += v / n;
        square[a] += v ** 2 / n;
        r2 += v ** 2;
      }
      expect(r2).toBeLessThanOrEqual(4.000001);
      if (r2 < 1) inner++;
    }
    console.info(`Bola: centro ${mean.map((m) => m.toFixed(4))}, momentos ${square}`);
    // La mitad del radio encierra un octavo del volumen.
    expect(Math.abs(inner / n - 1 / 8)).toBeLessThan(1 / n);
    for (const m of mean) expect(Math.abs(m)).toBeLessThan(0.02);
    // ⟨x²⟩ = R²/5
    for (const s of square) expect(Math.abs(s / (4 / 5) - 1)).toBeLessThan(0.02);
  });

  it('el campo es un disco plano y parejo, sin luciérnagas encimadas', () => {
    const n = 500;
    const p = fieldLayout(n, 10);
    expect(fieldLayout(n, 10)).toEqual(p);
    let square = 0;
    let nearest = Infinity;
    for (let i = 0; i < n; i++) {
      expect(p[3 * i + 1]).toBe(0);
      square += (p[3 * i] ** 2 + p[3 * i + 2] ** 2) / n;
      for (let j = 0; j < i; j++) {
        nearest = Math.min(nearest, Math.hypot(p[3 * i] - p[3 * j], p[3 * i + 2] - p[3 * j + 2]));
      }
    }
    expect(square).toBeCloseTo(50, 4); // ⟨r²⟩ = R²/2
    const spacing = 10 * Math.sqrt(Math.PI / n);
    console.info(`Campo: vecina más cercana a ${(nearest / spacing).toFixed(2)} del espacio medio`);
    expect(nearest / spacing).toBeGreaterThan(0.7);
  });
});
