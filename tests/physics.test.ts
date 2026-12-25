/** Pruebas contra respuestas conocidas: si la física miente, aquí se nota :o */
import { describe, expect, it } from 'vitest';
import { FixedStepper, createRng, sweep } from '@placa/core';
import {
  ChladniPlate,
  DoublePendulum,
  GROUNDS,
  PendulumArray,
  QuantumField,
  Sand,
  TRACK_WIDTH,
  Vehicle,
  type VehicleSettings,
} from '@placa/physics';

describe('péndulos', () => {
  const run = (p: PendulumArray, seconds: number, dt = 1 / 240) => {
    for (let i = 0; i < Math.round(seconds / dt); i++) p.step(dt);
  };

  it('conserva la energía sin fricción', () => {
    const p = new PendulumArray(12);
    p.release(1);
    const before = p.energy();
    run(p, 60);
    const drift = Math.abs(p.energy() / before - 1);
    console.info(`energía péndulos, 60 s: deriva ${drift.toExponential(2)}`);
    expect(drift).toBeLessThan(1e-6);
  });

  it('todos se reencuentran al cerrar el ciclo', () => {
    const p = new PendulumArray(12, 40);
    p.release(0.05);
    run(p, 40);
    for (const a of p.angle) expect(a).toBeCloseTo(0.05, 2);
  });

  it('con ángulo grande el ciclo se alarga como dice la solución exacta', () => {
    const p = new PendulumArray(12, 40);
    p.release(1);
    // T = T₀ / AGM(1, cos(A/2)), igual para todos los péndulos.
    const cycle = p.cycleSeconds();
    expect(cycle / 40).toBeCloseTo(1.06633, 4);
    const steps = Math.round(cycle * 240);
    run(p, cycle, cycle / steps);
    for (const a of p.angle) expect(a).toBeCloseTo(1, 4);
    expect(p.phase).toBeCloseTo(1, 6);
  });

  it('el periodo escala con 1/√g', () => {
    const period = (g: number) => {
      const p = new PendulumArray(1);
      p.gravity = g;
      p.release(0.02);
      const times: number[] = [];
      let step = 0;
      p.onCross = () => times.push(step / 960);
      for (; times.length < 3; step++) p.step(1 / 960);
      return times[2] - times[0];
    };
    expect(period(1.62) / period(9.81)).toBeCloseTo(Math.sqrt(9.81 / 1.62), 2);
  });

  it('cambiar de planeta en marcha conserva la amplitud de cada uno', () => {
    const p = new PendulumArray(8);
    p.release(1);
    run(p, 3.3);
    p.gravity = 1.62;
    for (let i = 0; i < p.count; i++) {
      const w2 = p.gravity / p.length[i];
      const cosine = Math.cos(p.angle[i]) - p.velocity[i] ** 2 / (2 * w2);
      expect(cosine).toBeCloseTo(Math.cos(1), 6);
    }
  });

  it('en todo el rango de los mandos nada explota y la fricción solo quita energía', () => {
    const angles = [10, 35, 60].map((d) => (d * Math.PI) / 180);
    let worst = 0;
    const rows = sweep({
      grid: { gravity: [1.6, 9.81, 25], damping: [0, 0.05, 0.3], angle: angles },
      create: ({ gravity, damping, angle }) => {
        const p = new PendulumArray(32);
        p.gravity = gravity;
        p.damping = damping;
        p.release(angle);
        const start = p.energy();
        return {
          step: (dt) => p.step(dt),
          measure: () => ({ ...p.measure(), kept: p.energy() / start }),
        };
      },
      dt: 1 / 240,
      steps: 30 * 240,
    });
    for (const row of rows) {
      expect(Number.isFinite(row['energy'])).toBe(true);
      expect(row['crossings']).toBeGreaterThan(0);
      if (row['damping'] === 0) worst = Math.max(worst, Math.abs(row['kept'] - 1));
      else expect(row['kept']).toBeLessThan(1);
    }
    console.info(`péndulos, barrido de mandos: peor deriva ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-4);
  });
});

describe('péndulo doble', () => {
  it('conserva la energía incluso en pleno caos', () => {
    const p = new DoublePendulum(2.2, 2.6);
    const before = p.energy();
    for (let i = 0; i < 30 * 2000; i++) p.step(1 / 2000);
    const drift = Math.abs(p.energy() / before - 1);
    console.info(`energía péndulo doble, 30 s: deriva ${drift.toExponential(2)}`);
    expect(drift).toBeLessThan(1e-4);
  });

  it('una diferencia mínima explota en el caos y no en el orden', () => {
    const growth = (a: number, b: number) => {
      const p = new DoublePendulum(a, b);
      const q = new DoublePendulum(a + 1e-7, b);
      for (let i = 0; i < 20 * 1000; i++) {
        p.step(1 / 1000);
        q.step(1 / 1000);
      }
      return (Math.abs(p.a - q.a) + Math.abs(p.b - q.b)) / 1e-7;
    };
    const calm = growth(0.3, 0.3);
    const wild = growth(2.2, 2.6);
    console.info(`péndulo doble, 20 s: orden x${calm.toFixed(0)}, caos x${wild.toExponential(1)}`);
    expect(calm).toBeLessThan(1e3);
    expect(wild).toBeGreaterThan(1e5);
  });
});

describe('carro diferencial', () => {
  const base: VehicleSettings = {
    gravity: 9.81,
    ground: { ...GROUNDS[0], roughness: 0, rolling: 0 },
    relief: 0,
    left: 0.6,
    right: 0.9,
    comForward: 0,
    comHeight: 0.1,
    mass: 40,
  };
  const run = (extra: Partial<VehicleSettings>, seconds = 6) => {
    const v = new Vehicle({ ...base, ...extra });
    for (let i = 0; i < seconds * 480; i++) v.step(1 / 480);
    return v;
  };

  it('con buen agarre sigue la cinemática ideal', () => {
    const v = run({});
    const ideal = (0.9 - 0.6) / TRACK_WIDTH;
    console.info(`giro real ${v.yawRate.toFixed(4)} vs ideal ${ideal.toFixed(4)} rad/s`);
    expect(Math.abs(v.yawRate / ideal - 1)).toBeLessThan(0.02);
  });

  it('las cargas suman el peso', () => {
    const v = run({ left: 0, right: 0 });
    const total = v.load.reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(40 * 9.81, 0);
  });

  it('en hielo se separa del ideal', () => {
    const v = run({ ground: GROUNDS[1], left: 1, right: 2.4 });
    const ideal = (2.4 - 1) / TRACK_WIDTH;
    expect(v.yawRate * Math.hypot(v.velocity[0], v.velocity[2])).toBeLessThan(0.7 * ideal * 1.7);
  });

  it('se vuelca con el centro de masa alto, y no con el bajo', () => {
    const fast = { left: 2.2, right: 3.8, ground: { ...base.ground, mu: 1.2 } };
    let tipped = 1;
    const tall = new Vehicle({ ...base, ...fast, comHeight: 0.75 });
    for (let i = 0; i < 6 * 480; i++) {
      tall.step(1 / 480);
      tipped = Math.min(tipped, tall.upright);
    }
    expect(tipped).toBeLessThan(0.3);
    expect(run({ ...fast, comHeight: -0.12 }).upright).toBeGreaterThan(0.8);
  });
});

describe('placa de Chladni', () => {
  it('la arena termina en las líneas nodales', () => {
    const plate = new ChladniPlate();
    plate.solve({ frequency: 500, baseFrequency: 30, driverX: 0, driverY: 0, damping: 0.04 });
    const sand = new Sand(3000, createRng(1));
    const before = sand.meanAmplitude(plate);
    for (let i = 0; i < 1500; i++) sand.step(plate, 1);
    const after = sand.meanAmplitude(plate);
    console.info(`amplitud bajo la arena: ${before.toFixed(3)} -> ${after.toFixed(3)}`);
    expect(after).toBeLessThan(before * 0.45);
  });
});

describe('onda cuántica', () => {
  const settings = { momentum: 0.9, barrier: 8, separation: 24, observed: false } as const;

  it('conserva la probabilidad sin esponja', () => {
    const q = new QuantumField();
    q.disableSponge();
    q.launch({ ...settings, scene: 'double' }, createRng(1));
    let worst = 0;
    for (let i = 0; i < 3000; i++) {
      q.step();
      worst = Math.max(worst, Math.abs(q.norm() - 1));
    }
    console.info(`norma cuántica: error máximo ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(0.03);
  });

  /** Visibilidad de las franjas: 1 = contraste total, 0 = mancha lisa. */
  const visibility = (observed: boolean) => {
    const q = new QuantumField();
    const rng = createRng(5);
    const rows = new Float64Array(q.ny);
    for (let shot = 0; shot < 6; shot++) {
      q.launch({ ...settings, scene: 'double', observed }, rng);
      for (let i = 0; i < 1300; i++) {
        q.step();
        for (const hit of q.detect(4000, rng)) rows[Math.round(hit.y)]++;
      }
    }
    const band = (y: number) => rows.slice(y - 2, y + 3).reduce((a, b) => a + b, 0);
    const middle = Math.round((q.ny - 1) / 2);
    const bright = band(middle);
    let dark = Infinity;
    for (let y = middle - 20; y <= middle; y++) dark = Math.min(dark, band(y));
    return (bright - dark) / (bright + dark);
  };

  it('espiar las rendijas borra la interferencia', () => {
    const waves = visibility(false);
    const spied = visibility(true);
    console.info(`visibilidad: sin espiar ${waves.toFixed(2)}, espiando ${spied.toFixed(2)}`);
    expect(waves).toBeGreaterThan(0.8);
    expect(spied).toBeLessThan(0.3);
  });

  it('hay efecto túnel: pasa algo aunque la barrera sea más alta que la energía', () => {
    const q = new QuantumField();
    q.launch({ ...settings, scene: 'tunnel', barrier: 1.6 }, createRng(1));
    const rng = createRng(2);
    for (let i = 0; i < 1000; i++) {
      q.step();
      q.detect(0, rng);
    }
    const t = q.transmitted();
    console.info(`túnel con barrera 1.6 E: pasa ${(t * 100).toFixed(1)} %`);
    expect(t).toBeGreaterThan(0.003);
    expect(t).toBeLessThan(0.7);
  });
});

describe('paso fijo', () => {
  it('da los mismos pasos a 30 y a 120 cuadros por segundo', () => {
    const count = (fps: number) => {
      const stepper = new FixedStepper(1 / 240);
      let n = 0;
      for (let i = 0; i < fps; i++) stepper.advance(1 / fps, () => n++);
      return n;
    };
    expect(Math.abs(count(30) - count(120))).toBeLessThanOrEqual(1);
  });
});
