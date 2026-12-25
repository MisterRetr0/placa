import { createRng, sweep } from '@placa/core';
import {
  baseFrequency,
  ChladniPlate,
  Cymatics,
  FLIGHT,
  LONGEST,
  REACH,
  REST,
  Sand,
  SAND_STEP,
  sandOrder,
  SHORTEST,
} from '@placa/physics';
import { describe, expect, it } from 'vitest';
import {
  GRAINS,
  grainInk,
  grainsText,
  modeText,
  RANGES,
  toneLevel,
} from '../apps/suite/src/labs/cimatica/rules.js';

const settings = { frequency: 900, force: 40, thickness: 1, driverX: 0, driverY: 0 };

describe('arena sobre la placa', () => {
  // Un paseo al azar con saltos de varianza h²/12 y sin preferencia de lado tiene densidad
  // estacionaria p ∝ 1/h². Es exacta cuando h cambia poco de un salto al siguiente : )
  it('se reparte como 1/h², la solución exacta del paseo al azar', () => {
    const plate = new ChladniPlate();
    const n = plate.size;
    for (let k = 0; k < n * n; k++) {
      plate.field[k] = 0.18 + 0.08 * Math.cos((Math.PI * (k % n)) / (n - 1));
    }
    const sand = new Sand(8000, createRng(3));
    const bins = new Array<number>(8).fill(0);
    let samples = 0;
    for (let i = 0; i < 6000 * FLIGHT; i++) {
      sand.step(plate, 1, 2); // el doble de largo: se asienta en la cuarta parte
      if (i < 2000 * FLIGHT || i % (50 * FLIGHT) !== 0) continue;
      samples += sand.count;
      for (const u of sand.u) bins[Math.min(7, Math.floor(u * 8))] += 1;
    }
    const exact = bins.map((_, k) => {
      let sum = 0;
      for (let q = 0; q < 50; q++) {
        const lift = plate.sample((k + (q + 0.5) / 50) / 8, 0.5) - REST;
        const hop = SHORTEST + REACH * lift;
        expect(hop).toBeLessThan(LONGEST);
        sum += 1 / hop ** 2;
      }
      return sum;
    });
    const total = exact.reduce((a, b) => a + b);
    const worst = Math.max(
      ...bins.map((found, k) => Math.abs(found / samples / (exact[k] / total) - 1)),
    );
    console.info(`arena contra 1/h²: error máximo ${(worst * 100).toFixed(1)} %`);
    expect(worst).toBeLessThan(0.05); // el resto es ruido de contar granos
  });

  it('sin fuerza suficiente no se mueve ni un grano', () => {
    const model = new Cymatics({ ...settings, force: 1 }, 500, createRng(1));
    const before = [...model.sand.u, ...model.sand.v];
    for (let i = 0; i < 240; i++) model.step(SAND_STEP);
    expect([...model.sand.u, ...model.sand.v]).toEqual(before);
  });

  it('forma la figura en segundos y la deja quieta', () => {
    const model = new Cymatics(settings, 5000, createRng(1));
    const start = model.measure()['order'];
    for (let i = 0; i < 1200; i++) model.step(SAND_STEP);
    const end = model.measure()['order'];
    console.info(`orden de la arena en 10 s: ${start.toFixed(2)} -> ${end.toFixed(2)}`);
    expect(Math.abs(start)).toBeLessThan(0.05);
    expect(end).toBeGreaterThan(0.85);
  });

  it('cambia cuántos granos hay sin perder la figura', () => {
    const model = new Cymatics(settings, 5000, createRng(1));
    for (let i = 0; i < 1200; i++) model.step(SAND_STEP);
    const before = model.measure()['order'];
    model.resize(20_000);
    expect(model.sand.count).toBe(20_000);
    expect(model.measure()['order']).toBeGreaterThan(before - 0.08);
  });

  it('la placa del doble de grosor resuena al doble de frecuencia', () => {
    expect(baseFrequency(2) / baseFrequency(1)).toBeCloseTo(2, 12);
    const thin = new Cymatics(settings, 0, createRng(1));
    const thick = new Cymatics({ ...settings, frequency: 1800, thickness: 2 }, 0, createRng(1));
    thin.plate.field.forEach((a, k) => expect(thick.plate.field[k]).toBeCloseTo(a, 5));
  });

  it('el orden va de 0 a 1', () => {
    expect(sandOrder(0.3, 0.3)).toBe(0);
    expect(sandOrder(0, 0.3)).toBe(1);
    expect(sandOrder(0.4, 0.3)).toBe(0);
  });
});

describe('laboratorio de cimática', () => {
  it('aguanta los topes de todas las perillas', () => {
    const { frequency, force, thickness, driver } = RANGES;
    const rows = [
      ...sweep({
        grid: {
          frequency: [frequency.min, 370, 900, 1430, frequency.max],
          force: [force.min, 10, force.max],
          thickness: [thickness.min, 1.3, thickness.max],
          driverX: [driver.min, 0, 5],
          driverY: [0, driver.max],
        },
        create: (point) => {
          const model = new Cymatics(point, 300, createRng(5));
          return {
            step: (dt) => model.step(dt),
            measure: () => ({
              ...model.measure(),
              peak: Math.max(...model.plate.field.map(Math.abs)),
              inside: Number([...model.sand.u, ...model.sand.v].every((x) => x >= 0 && x <= 1)),
            }),
          };
        },
        dt: SAND_STEP,
        steps: 600,
      }),
    ];
    expect(rows).toHaveLength(270);
    for (const row of rows) {
      const found = JSON.stringify(row);
      expect(found).not.toContain('null'); // así se escribe un NaN en JSON
      expect(row.inside, found).toBe(1);
      expect(row.peak, found).toBeCloseTo(1, 5);
    }
  });

  it('no pide modos que el modelo no calcula', () => {
    expect(RANGES.frequency.max / baseFrequency(RANGES.thickness.min)).toBeLessThan(81);
  });

  it('el tono calla sin fuerza y nunca pasa de su tope', () => {
    expect(toneLevel(900, 0)).toBe(0);
    for (const frequency of [80, 250, 900, 2000]) {
      expect(toneLevel(frequency, 50)).toBeLessThanOrEqual(0.6);
      expect(toneLevel(frequency, 20)).toBeLessThan(toneLevel(frequency, 50));
    }
    expect(toneLevel(2000, 50)).toBeLessThan(toneLevel(200, 50));
  });

  it('más nivel, más granos, y cada uno alumbra lo justo', () => {
    for (const plans of Object.values(GRAINS)) {
      const { low, medium, high, ultra } = plans;
      expect(low.count).toBeLessThan(medium.count);
      expect(medium.count).toBeLessThan(high.count);
      expect(high.count).toBeLessThan(ultra.count);
      for (const plan of Object.values(plans)) {
        expect(grainInk(plan)).toBeGreaterThan(2 / 255); // menos se pierde en 8 bits
        expect(grainInk(plan)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('dice el modo y los granos en palabras', () => {
    expect(modeText([2, 4])).toBe('2 × 4');
    expect(grainsText(1_000_000, 'webgpu')).toBe('1\u00a0000\u00a0000 en WebGPU');
    expect(grainsText(40_000, 'cpu')).toBe('40\u00a0000 en CPU');
  });
});
