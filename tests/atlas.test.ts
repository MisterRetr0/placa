import { sweep } from '@placa/core';
import {
  DoublePendulum,
  DoublePendulumField,
  fieldEnergy,
  WHOLE_MAP,
  wrapAngle,
} from '@placa/physics';
import { describe, expect, it } from 'vitest';
import { pendulumLight } from '../apps/suite/src/labs/atlas/field.js';
import {
  apart,
  betweenWindows,
  DEGREE,
  DIFFERENCES,
  fromWindow,
  growthText,
  LIGHT_LAG,
  pendulumsText,
  PLANS,
  RANGES,
  togetherText,
  toWindow,
  twinPitch,
  zoomWindow,
} from '../apps/suite/src/labs/atlas/rules.js';
import { Twins } from '../apps/suite/src/labs/atlas/twins.js';

describe('el mapa de péndulos dobles', () => {
  it('da en cada punto lo mismo que DoublePendulum suelto', () => {
    const field = new DoublePendulumField(6);
    const alone = Array.from(
      { length: field.count },
      (_, i) => new DoublePendulum(field.state[i * 4], field.state[i * 4 + 1]),
    );
    for (let i = 0; i < 960; i++) {
      field.step(1 / 480);
      for (const pendulum of alone) pendulum.step(1 / 480);
    }
    alone.forEach(({ a, b, wa, wb }, i) => {
      const [fa, fb, fwa, fwb] = field.state.subarray(i * 4);
      // Dos segundos de caos agrandan el redondeo, pero ni de lejos hasta aquí : )
      expect(apart(a, b, fa, fb)).toBeLessThan(1e-8);
      expect(Math.abs(wa - fwa) + Math.abs(wb - fwb)).toBeLessThan(1e-7);
      expect(field.energy(i)).toBeCloseTo(alone[i].energy(), 7);
    });
  });

  it('pone los ángulos iniciales según el lugar y la ventana', () => {
    const window = { a: 1, b: -2, span: 0.4 };
    const field = new DoublePendulumField(4, window);
    expect(field.state[0]).toBeCloseTo(1 - 0.15, 12);
    expect(field.state[1]).toBeCloseTo(-2 - 0.15, 12);
    const last = field.state.length - 4;
    expect(field.state[last]).toBeCloseTo(1.15, 12);
    expect(field.state[last + 1]).toBeCloseTo(-1.85, 12);
    // Una ventana que cruza la vertical de arriba da la vuelta.
    const across = new DoublePendulumField(4, { a: Math.PI, b: 0, span: 0.4 });
    expect(across.state[12]).toBeCloseTo(-Math.PI + 0.15, 12);
    expect(() => new DoublePendulumField(0)).toThrow(RangeError);
  });

  // Runge-Kutta 4 no conserva la energía exacta: se acepta menos del 0.1 % de la escala,
  // que va de 0 a 29 J/kg. A la mitad de paso la deriva debe caer unas 2⁵ veces.
  it.each(['webgpu', 'cpu'] as const)('conserva la energía 20 s con el paso de %s', (backend) => {
    const { dt } = PLANS[backend].medium;
    const drift = (step: number): number => {
      const field = new DoublePendulumField(24);
      for (let i = 0; i < Math.round(20 / step); i++) field.step(step);
      return field.energyDrift().mean;
    };
    const full = drift(dt);
    expect(full).toBeLessThan(0.0145);
    expect(full / drift(dt / 2)).toBeGreaterThan(16);
  });

  it('es simétrico: el péndulo espejo hace el movimiento espejo', () => {
    const field = new DoublePendulumField(8);
    for (let i = 0; i < 240; i++) field.step(1 / 240);
    for (let i = 0; i < field.count; i++) {
      const mirror = field.count - 1 - i;
      expect(field.state[i * 4] + field.state[mirror * 4]).toBeCloseTo(0, 9);
    }
  });

  it('cumple Simulation, vuelve a empezar y se deja barrer', () => {
    const rows = [
      ...sweep({
        grid: { side: [4, 8] },
        create: ({ side }) => new DoublePendulumField(side),
        steps: 240,
        dt: 1 / 240,
      }),
    ];
    expect(rows).toHaveLength(2);
    for (const { energyDrift } of rows) expect(energyDrift).toBeLessThan(0.001);
    const field = new DoublePendulumField(4);
    const before = field.state.slice();
    field.step(0.01);
    expect(field.state).not.toEqual(before);
    field.release();
    expect(field.state).toEqual(before);
    expect(field.measure()).toEqual({ time: 0, energyDrift: 0, worstEnergyDrift: 0 });
    expect(fieldEnergy([0, 0, 0, 0], 0, 9.81, 0.5)).toBe(0);
  });
});

describe('la ventana del mapa', () => {
  it('va del lugar al ángulo y vuelve', () => {
    const window = zoomWindow(3.1, -3, 16);
    const [a, b] = fromWindow(window, 0.9, 0.2);
    const [u, v] = toWindow(window, a, b);
    expect(u).toBeCloseTo(0.9, 9);
    expect(v).toBeCloseTo(0.2, 9);
    expect(Math.abs(a)).toBeLessThanOrEqual(Math.PI);
    expect(zoomWindow(1, 2, 1)).toBe(WHOLE_MAP);
  });

  it('viaja sin perder de vista el punto elegido', () => {
    const goal = zoomWindow(1.9, -1.1, 256);
    for (let t = 0; t <= 1; t += 0.05) {
      const [u, v] = toWindow(betweenWindows(WHOLE_MAP, goal, t), 1.9, -1.1);
      expect(u).toBeGreaterThan(0);
      expect(u).toBeLessThan(1);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    }
    expect(betweenWindows(WHOLE_MAP, goal, 1).span).toBeCloseTo(goal.span, 12);
    expect(betweenWindows(WHOLE_MAP, goal, 0)).toEqual(WHOLE_MAP);
  });
});

describe('los gemelos', () => {
  const start = { a: 112 * DEGREE, b: -64 * DEGREE };
  const drop = (count: number, gap: number, from = start): Twins => {
    const twins = new Twins();
    twins.release({ start: from, count, gap: gap * DEGREE, glide: false });
    return twins;
  };
  const run = (twins: Twins, seconds: number): void => {
    for (let i = 0; i < seconds * 60; i++) twins.update(1 / 60);
  };

  it('empiezan a la diferencia pedida y el primero es el elegido', () => {
    for (const { id } of DIFFERENCES) {
      const twins = drop(5, Number(id));
      expect(twins.poses[0]).toEqual(start);
      expect(apart(twins.poses[1].a, 0, twins.poses[0].a, 0) / DEGREE).toBeCloseTo(Number(id), 9);
      expect(twins.growth()).toBeCloseTo(1, 4);
    }
  });

  it('en el caos se separan y en el orden siguen juntos', () => {
    const chaos = drop(3, 0.001);
    const order = drop(3, 0.001, { a: 0.2, b: 0.2 });
    run(chaos, 15);
    run(order, 15);
    expect(chaos.split).toBeDefined();
    expect(order.split).toBeUndefined();
    expect(chaos.growth()).toBeGreaterThan(1000);
    expect(order.growth()).toBeLessThan(50);
  });

  it('van despacio al arranque nuevo antes de soltarse', () => {
    const twins = drop(2, 1);
    run(twins, 1);
    const before = { ...twins.poses[0] };
    twins.release({ start: { a: -1, b: 2 }, count: 4, gap: DEGREE, glide: true });
    expect(twins.poses[0]).toEqual(before);
    expect(twins.size).toBe(4);
    twins.update(1 / 60);
    expect(twins.released).toBe(false);
    expect(apart(twins.poses[0].a, twins.poses[0].b, before.a, before.b)).toBeLessThan(0.05);
    run(twins, 0.6);
    expect(twins.released).toBe(true);
  });

  it('suenan al unísono solo si están en el mismo sitio', () => {
    expect(twinPitch(0)).toBe(110);
    expect(twinPitch(1) / twinPitch(-1)).toBeCloseTo(2 ** (10 / 12), 9);
    const together = drop(4, 0.000001);
    const notes = [0, 1, 2, 3].map((i) => twinPitch(together.tip(i).height));
    for (const note of notes) expect(note).toBeCloseTo(notes[0], 5);
  });
});

describe('las reglas del Atlas', () => {
  it('el mapa entra en grupos de 64 y crece con el nivel', () => {
    for (const plans of Object.values(PLANS)) {
      const sides = [plans.low, plans.medium, plans.high, plans.ultra].map(({ side }) => side);
      expect(sides).toEqual([...sides].sort((x, y) => x - y));
    }
    for (const { side } of Object.values(PLANS.webgpu)) expect(side % 64).toBe(0);
    expect(PLANS.webgpu.ultra.side).toBe(2048);
  });

  // Lo que va y viene más de tres veces por segundo tiene que llegar aplanado a la pantalla.
  it('la luz de un péndulo que da vueltas a 4 Hz se queda en menos de un cuarto', () => {
    const dt = 1 / 240;
    const follow = 1 - Math.exp(-dt / LIGHT_LAG);
    let light = 0.5;
    let [low, high] = [1, 0];
    for (let i = 0; i < 960; i++) {
      const angle = 2 * Math.PI * 4 * i * dt;
      light += (pendulumLight(angle, angle) - light) * follow;
      if (i < 480) continue;
      low = Math.min(low, light);
      high = Math.max(high, light);
    }
    expect(high - low).toBeLessThan(0.25);
  });

  it('dice las cifras con palabras', () => {
    expect(growthText(1.04)).toBe('×1.0');
    expect(growthText(12400)).toBe('×12\u00a0400');
    expect(growthText(Number.NaN)).toBe('×1');
    expect(togetherText(4.21, undefined)).toBe('4.2 s y sigue');
    expect(togetherText(9, 4.21)).toBe('4.2 s');
    expect(pendulumsText(4194304, 'webgpu')).toBe('4\u00a0194\u00a0304 en WebGPU');
    expect(wrapAngle(RANGES.upper.max * DEGREE + 0.1)).toBeCloseTo(-Math.PI + 0.1, 12);
  });
});
