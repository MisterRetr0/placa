/** El laboratorio del carro: que sus topes no rompan nada y que no pueda destellar : ) */
import { describe, expect, it } from 'vitest';
import { combinations } from '@placa/core';
import { GROUNDS, Vehicle, type Ground, type VehicleSettings } from '@placa/physics';
import carro from '../apps/suite/src/labs/carro/index.ts';
import {
  GIVE_UP,
  GROUND_CHOICES,
  RANGES,
  Rescue,
  sharesText,
  SlipTint,
  statusText,
  STEP,
  TOO_FAR,
} from '../apps/suite/src/labs/carro/rules.ts';

const FRAME = 1 / 60;

function ground(name: string): Ground {
  const found = GROUNDS.find((g) => g.name === name);
  if (!found) throw new RangeError(name);
  return found;
}

const settings = (over: Partial<VehicleSettings> = {}): VehicleSettings => ({
  gravity: 9.81,
  ground: ground('Asfalto'),
  relief: 0.15,
  left: 0.9,
  right: 1.3,
  comForward: 0,
  comHeight: 0.1,
  mass: 20,
  ...over,
});

describe('carro: ficha', () => {
  it('los suelos del selector son los del modelo', () => {
    expect(GROUND_CHOICES.map((c) => c.label)).toEqual(GROUNDS.map((g) => g.name));
  });

  it('cada perilla arranca dentro de su rango', () => {
    for (const param of carro.params) {
      if (param.kind !== 'knob') continue;
      expect(param.value).toBeGreaterThanOrEqual(param.min);
      expect(param.value).toBeLessThanOrEqual(param.max);
    }
  });
});

describe('carro: tinte sin destellos', () => {
  it('aunque el deslizamiento tiemble en cada cuadro, no se enciende más de tres veces por segundo', () => {
    const tint = new SlipTint();
    const starts: number[] = [];
    let was = false;
    let before = 0;
    let jump = 0;
    for (let i = 0; i < 900; i++) {
      // Peor caso: cambia de opinión cada pocos cuadros, a distintos ritmos.
      const slip = Math.floor(i / (1 + Math.floor(i / 90))) % 2 ? 2 : 0;
      tint.update(slip, FRAME, i * FRAME);
      if (tint.on && !was) starts.push(i * FRAME);
      was = tint.on;
      jump = Math.max(jump, Math.abs(tint.level - before));
      before = tint.level;
    }
    expect(starts.length).toBeGreaterThan(3);
    for (const start of starts) {
      expect(starts.filter((t) => t >= start && t < start + 1).length).toBeLessThanOrEqual(3);
    }
    // Entra y sale en rampa, nunca de golpe.
    expect(jump).toBeLessThan(0.12);
  });

  it('tiene histéresis: cerca del umbral no cambia', () => {
    const tint = new SlipTint();
    tint.update(0.2, FRAME, 0);
    expect(tint.on).toBe(false);
    tint.update(0.3, FRAME, 1);
    for (let i = 0; i < 60; i++) tint.update(0.2, FRAME, 1 + i * FRAME);
    expect(tint.on).toBe(true);
    tint.update(0.1, FRAME, 3);
    expect(tint.on).toBe(false);
  });
});

describe('carro: palabras y rescate', () => {
  it('el estado se dice con texto', () => {
    expect(statusText(1, 200, false, false)).toBe('Con agarre');
    expect(statusText(1, 200, true, false)).toBe('Resbala la izquierda');
    expect(statusText(1, 200, true, true)).toBe('Resbalan las dos');
    expect(statusText(1, 0, false, false)).toBe('En el aire');
    expect(statusText(-0.9, 0, false, false)).toBe('Volcado');
    expect(sharesText(['izq', 'der'], [30, 10])).toBe('izq 75 % · der 25 %');
    expect(sharesText(['izq'], [0])).toBe('en el aire');
  });

  it('vuelve el contorno si se va lejos y reinicia si queda volcado', () => {
    const rescue = new Rescue();
    expect(rescue.update(FRAME, TOO_FAR + 1, 1)).toBe('sync');
    for (let t = 0; t < GIVE_UP - 0.1; t += FRAME) {
      expect(rescue.update(FRAME, 0, -1)).toBeUndefined();
    }
    let help: string | undefined;
    for (let i = 0; i < 12; i++) help ??= rescue.update(FRAME, 0, -1);
    expect(help).toBe('reset');
  });
});

describe('carro: modelo dentro de los topes', () => {
  // El chasis mide 0.3 m: un golpe puede hundir una esquina un momento, no tragárselo.
  const DEEPEST = 0.25;
  const CORNERS = combinations({ x: [-0.5, 0.5], y: [-0.06, 0.24], z: [-0.26, 0.26] });

  it('en los extremos no hay NaN ni el carro atraviesa el suelo', () => {
    const { wheel, gravity, mass, relief, comForward, comHeight } = RANGES;
    const ends = (range: { min: number; max: number }): number[] => [range.min, range.max];
    const points = combinations({
      surface: GROUNDS.map((_, i) => i),
      gravity: ends(gravity),
      wheels: [0, 1, 2],
      mass: ends(mass),
      comForward: ends(comForward),
      comHeight: ends(comHeight),
      relief: ends(relief),
    });
    const pairs = [
      { left: wheel.max, right: wheel.max },
      { left: wheel.min, right: wheel.max },
      { left: wheel.max, right: wheel.min },
    ];
    let deepest = 0;
    for (const { surface, wheels, ...point } of points) {
      const car = new Vehicle(
        settings({ ...point, ...pairs[wheels], ground: GROUNDS[surface] ?? ground('Asfalto') }),
      );
      for (let i = 1; i <= 4 / STEP; i++) {
        car.step(STEP);
        if (i % 24) continue;
        for (const { x, y, z } of CORNERS) {
          const [px, py, pz] = car.pointToWorld([x, y, z]);
          deepest = Math.max(deepest, car.height(px, pz) - py);
        }
      }
      expect(Object.values(car.measure()).every(Number.isFinite)).toBe(true);
    }
    expect(deepest).toBeLessThan(DEEPEST);
  }, 60_000);

  it('cambiar suelo o centro de masa en marcha no teletransporta el chasis', () => {
    const car = new Vehicle(settings());
    for (let i = 0; i < 4 / STEP; i++) car.step(STEP);
    const at = car.pointToWorld([0, 0, 0]);
    car.setCenter(0.3, 0.6);
    car.pointToWorld([0, 0, 0]).forEach((v, i) => expect(v).toBeCloseTo(at[i] ?? NaN, 9));
    const [x, y, z] = car.position;
    const gap = y - car.height(x, z);
    car.setTerrain(ground('Regolito'), 0.5);
    expect(car.position[1] - car.height(x, z)).toBeCloseTo(gap, 9);
  });

  it('el contorno puede volver a salir desde el carro', () => {
    const car = new Vehicle(settings({ ground: ground('Hielo'), left: -2, right: 3 }));
    for (let i = 0; i < 5 / STEP; i++) car.step(STEP);
    car.syncIdeal();
    expect(car.measure()['separation']).toBeCloseTo(0, 9);
  });
});
