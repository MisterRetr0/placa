/** La cuadrícula del fondo contra las fórmulas de una red de masas y resortes : ) */
import { describe, expect, it } from 'vitest';
import { createRng } from '@placa/core';
import { SpringGrid, type SpringGridOptions } from '@placa/render';

const DT = 1 / 240;
const COLS = 49;
const ROWS = 33;
const FREE: SpringGridOptions = { damping: 0 };

const run = (grid: SpringGrid, seconds: number, dt = DT) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) grid.step(dt);
};

/** Forma del modo normal (p, q): senos que se anulan en el borde fijo. */
const modeShape = (grid: SpringGrid, p: number, q: number) =>
  grid.heights.map((_, i) => {
    const x = i % grid.cols;
    const y = Math.floor(i / grid.cols);
    return (
      Math.sin((p * Math.PI * x) / (grid.cols - 1)) * Math.sin((q * Math.PI * y) / (grid.rows - 1))
    );
  });

/** Dispersión de la red discreta, en rad/s. */
const modeFrequency = (grid: SpringGrid, p: number, q: number) => {
  const sx = Math.sin((p * Math.PI) / (2 * (grid.cols - 1)));
  const sy = Math.sin((q * Math.PI) / (2 * (grid.rows - 1)));
  return Math.sqrt((grid.anchor + 4 * grid.stiffness * (sx * sx + sy * sy)) / grid.mass);
};

/** Producto a·K·b, escrito aparte del modelo para no comprobarlo consigo mismo. */
const elastic = (grid: SpringGrid, a: Float64Array, b: Float64Array) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += grid.anchor * a[i] * b[i];
    if (i % grid.cols < grid.cols - 1) {
      sum += grid.stiffness * (a[i + 1] - a[i]) * (b[i + 1] - b[i]);
    }
    if (i + grid.cols < a.length) {
      sum += grid.stiffness * (a[i + grid.cols] - a[i]) * (b[i + grid.cols] - b[i]);
    }
  }
  return sum;
};

describe('cuadrícula de resortes', () => {
  it('conserva la energía sin amortiguamiento', () => {
    const grid = new SpringGrid(COLS, ROWS, FREE);
    grid.push(20, 14, 1, 3);
    run(grid, 0.5);
    grid.clearForces();

    // El esquema conserva exactamente T + z(n)·K·z(n-1)/2; la energía física oscila alrededor :o
    const previous = grid.heights.slice();
    const invariant = () => {
      const kinetic = grid.velocities.reduce((sum, v) => sum + 0.5 * grid.mass * v * v, 0);
      return kinetic + 0.5 * elastic(grid, grid.heights, previous);
    };
    grid.step(DT);
    const exact = invariant();
    let ripple = 0;
    let drift = 0;
    for (let i = 0; i < 60 * 240; i++) {
      previous.set(grid.heights);
      grid.step(DT);
      ripple = Math.max(ripple, Math.abs(grid.energy() / exact - 1));
      if (i % 240 === 0) drift = Math.max(drift, Math.abs(invariant() / exact - 1));
    }
    console.info(
      `energía cuadrícula, 60 s: oscila ${ripple.toExponential(2)}, deriva ${drift.toExponential(2)}`,
    );
    expect(drift).toBeLessThan(1e-11);
    expect(ripple).toBeLessThan(0.05);
  });

  it.each([
    [1, 1],
    [5, 3],
    [20, 11],
    [47, 31],
  ])('el modo (%i, %i) oscila a la frecuencia de la red', (p, q) => {
    const grid = new SpringGrid(COLS, ROWS, FREE);
    const shape = modeShape(grid, p, q);
    grid.heights.set(shape);
    const omega = modeFrequency(grid, p, q);
    // Euler semi-implícito corre un poco rápido: sin(θ/2) = ω·dt/2
    const theta = 2 * Math.asin((omega * DT) / 2);
    const steps = 2400;
    let worst = 0;
    let crossings = 0;
    let first = 0;
    let last = 0;
    const probe = shape.reduce((best, v, i) => (Math.abs(v) > Math.abs(shape[best]) ? i : best), 0);
    for (let n = 1; n <= steps; n++) {
      const before = grid.heights[probe];
      grid.step(DT);
      const after = grid.heights[probe];
      const expected = Math.cos((n + 0.5) * theta) / Math.cos(theta / 2);
      for (let i = 0; i < shape.length; i++) {
        worst = Math.max(worst, Math.abs(grid.heights[i] - expected * shape[i]));
      }
      if (before * after < 0) {
        last = (n - 1 + before / (before - after)) * DT;
        if (crossings++ === 0) first = last;
      }
    }
    const measured = (Math.PI * (crossings - 1)) / (last - first);
    const error = measured / omega - 1;
    console.info(
      `modo (${p}, ${q}): ${measured.toFixed(4)} vs ${omega.toFixed(4)} rad/s, ` +
        `error ${error.toExponential(2)}; campo ${worst.toExponential(2)}`,
    );
    expect(worst).toBeLessThan(1e-9);
    // Error teórico en frecuencia: (ω·dt)²/24, más el de localizar los cruces.
    expect(Math.abs(error)).toBeLessThan((omega * DT) ** 2 / 24 + 2e-4);
  });

  it('con amortiguamiento converge a la solución continua, a primer orden', () => {
    const errorWith = (dt: number) => {
      const grid = new SpringGrid(COLS, ROWS);
      const shape = modeShape(grid, 5, 3);
      grid.heights.set(shape);
      const gamma = grid.damping / grid.mass / 2;
      const omega = Math.sqrt(modeFrequency(grid, 5, 3) ** 2 - gamma ** 2);
      let worst = 0;
      for (let n = 1; n <= Math.round(2 / dt); n++) {
        grid.step(dt);
        const t = n * dt;
        const exact =
          Math.exp(-gamma * t) * (Math.cos(omega * t) + (gamma / omega) * Math.sin(omega * t));
        for (let i = 0; i < shape.length; i++) {
          worst = Math.max(worst, Math.abs(grid.heights[i] - exact * shape[i]));
        }
      }
      return worst;
    };
    const coarse = errorWith(DT);
    const fine = errorWith(DT / 2);
    console.info(
      `modo amortiguado: error ${coarse.toExponential(2)} a 1/240 s, ${fine.toExponential(2)} a 1/480 s`,
    );
    expect(coarse).toBeLessThan(0.05);
    expect(coarse / fine).toBeCloseTo(2, 1);
  });

  it('un empuje sostenido deja justo la forma pedida', () => {
    const grid = new SpringGrid(COLS, ROWS);
    grid.push(18.3, 15.6, 1.5, 3);
    grid.push(31, 17, -0.8, 3);
    run(grid, 12);
    const bump = (x: number, y: number, cx: number, cy: number) =>
      Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / 9);
    let worst = 0;
    grid.heights.forEach((z, i) => {
      const x = i % COLS;
      const y = Math.floor(i / COLS);
      const target = -1.5 * bump(x, y, 18.3, 15.6) + 0.8 * bump(x, y, 31, 17);
      worst = Math.max(worst, Math.abs(z - target));
    });
    console.info(`equilibrio con empuje: error ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-6);
    expect(grid.heights[17 * COLS + 31]).toBeGreaterThan(0);
    expect(grid.heights[16 * COLS + 18]).toBeLessThan(0);
  });

  it('al soltarla se asienta en unos dos segundos y vuelve al reposo', () => {
    const grid = new SpringGrid(COLS, ROWS);
    grid.push(24, 16, 1, 3);
    run(grid, 3);
    const start = grid.measure().maxHeight;
    grid.clearForces();
    run(grid, 0.5);
    const early = grid.measure().maxHeight / start;
    run(grid, 1.5);
    const settled = grid.measure().maxHeight / start;
    console.info(`asentamiento: ${early.toFixed(3)} a 0.5 s, ${settled.toFixed(4)} a 2 s`);
    expect(early).toBeGreaterThan(0.05);
    expect(settled).toBeLessThan(0.05);
    run(grid, 18);
    expect(grid.measure().maxHeight).toBeLessThan(1e-12);
    expect(grid.energy()).toBeLessThan(1e-20);
  });

  it('la perturbación avanza un vecino por paso, ni más ni menos', () => {
    const grid = new SpringGrid(COLS, ROWS);
    const center = 16 * COLS + 24;
    grid.heights[center] = 1;
    for (let n = 1; n <= 10; n++) {
      grid.step(DT);
      expect(grid.heights[center + n]).toBeGreaterThan(0);
      expect(grid.heights[center + n * COLS]).toBeGreaterThan(0);
      expect(grid.heights[center + n + 1]).toBe(0);
    }
  });

  it('la onda llega más tarde cuanto más lejos', () => {
    const grid = new SpringGrid(COLS, ROWS);
    grid.push(24, 16, 1, 2);
    const distances = [6, 12, 18];
    const arrival = distances.map(() => 0);
    for (let i = 1; i <= 2 * 240; i++) {
      grid.step(DT);
      distances.forEach((d, j) => {
        if (arrival[j] === 0 && Math.abs(grid.heights[16 * COLS + 24 + d]) > 0.005) {
          arrival[j] = i * DT;
        }
      });
    }
    console.info(`llegada a 6, 12 y 18 celdas: ${arrival.map((t) => t.toFixed(2)).join(', ')} s`);
    expect(arrival[0]).toBeGreaterThan(0);
    expect(arrival[1]).toBeGreaterThan(arrival[0]);
    expect(arrival[2]).toBeGreaterThan(arrival[1]);
  });

  it('es estable hasta su límite y falla claro al pasarlo', () => {
    const rng = createRng(7);
    const grid = new SpringGrid(COLS, ROWS);
    for (let y = 1; y < ROWS - 1; y++) {
      for (let x = 1; x < COLS - 1; x++) grid.heights[y * COLS + x] = rng() - 0.5;
    }
    for (let i = 0; i < 20_000; i++) grid.step(grid.maxDt);
    console.info(`paso máximo: ${(grid.maxDt * 1000).toFixed(1)} ms`);
    // Cero exacto: si quedaran números subnormales, el fondo quieto saldría carísimo :o
    expect(grid.measure().maxHeight).toBe(0);
    expect(grid.maxDt).toBeGreaterThan(4 * DT);
    expect(() => grid.step(grid.maxDt * 1.001)).toThrow(/inestable/);
    expect(() => grid.step(Number.NaN)).toThrow(RangeError);
  });

  it('rechaza mallas, parámetros y empujes sin sentido', () => {
    expect(() => new SpringGrid(2, 10)).toThrow(RangeError);
    expect(() => new SpringGrid(10, 10, { mass: 0 })).toThrow(RangeError);
    expect(() => new SpringGrid(10, 10, { damping: -1 })).toThrow(RangeError);
    const grid = new SpringGrid(10, 10);
    expect(() => grid.push(5, 5, 1, 0)).toThrow(RangeError);
    expect(() => grid.push(Number.NaN, 5, 1, 2)).toThrow(RangeError);
  });
});
