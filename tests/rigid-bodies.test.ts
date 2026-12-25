/** Los cuerpos rígidos contra soluciones exactas y leyes de conservación : ) */
import { createRng } from '@placa/core';
import {
  createRigidWorld,
  massProperties,
  RIGID_MATERIALS,
  type Quat,
  type RigidBodyState,
  type RigidWorld,
  type RigidWorldOptions,
} from '@placa/physics';
import { afterEach, describe, expect, it } from 'vitest';

const DT = 1 / 120;
const G = 9.81;
const UPRIGHT: Quat = [0, 0, 0, 1];
const open: RigidWorld[] = [];

async function world(options: Partial<RigidWorldOptions> = {}): Promise<RigidWorld> {
  const made = await createRigidWorld({ rng: createRng(3), ...options });
  open.push(made);
  return made;
}
afterEach(() => open.splice(0).forEach((made) => made.dispose()));

const run = (made: RigidWorld, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds / DT); i++) made.step(DT);
};

/** Suelta una esfera desde `height` m y devuelve cuánto sube tras cada rebote, sobre `height`. */
async function rebounds(restitution: number, height: number): Promise<number[]> {
  const made = await world({ tray: 2, surface: { restitution, friction: 0 } });
  const ball = made.add({
    shape: 'sphere',
    material: 'steel',
    size: 0.2,
    position: [0, 0.2 + height, 0],
    rotation: UPRIGHT,
  });
  const peaks: number[] = [];
  let before = 0;
  for (let i = 0; i < 700; i++) {
    made.step(DT);
    const vy = ball.velocity[1];
    if (before > 0 && vy <= 0) peaks.push((ball.position[1] - 0.2) / height);
    before = vy;
  }
  return peaks;
}

describe('cuerpos rígidos', () => {
  it('en caída libre sigue y = −g·t²/2, sin golpes', async () => {
    const made = await world();
    const body = made.add({ shape: 'box', material: 'wood', size: 0.2, position: [0, 0, 0] });
    run(made, 1);
    expect(body.velocity[1]).toBeCloseTo(-G, 3);
    // El error del integrador semi-implícito es de menos de g·dt·t.
    expect(Math.abs(body.position[1] + G / 2)).toBeLessThan(G * DT);
    expect(made.impacts).toBe(0);
  });

  it('rebota hasta e² de la altura', async () => {
    for (const e of [0.5, 0.8]) {
      const [first, second] = await rebounds(e, 1);
      expect(Math.abs(first - e * e)).toBeLessThan(0.04);
      expect(Math.abs(second - e ** 4)).toBeLessThan(0.04);
    }
  });

  it('con restitución 1 casi no pierde energía en un rebote', async () => {
    // Los contactos de Rapier son resortes duros: pierde menos del 2 % por rebote.
    const [first] = await rebounds(1, 2);
    expect(first).toBeGreaterThan(0.98);
    expect(first).toBeLessThan(1.005);
  });

  it('un choque sin gravedad conserva el momento lineal y no crea energía', async () => {
    for (const offset of [0, 0.6]) {
      const made = await world({ gravity: 0 });
      const spec = { size: 0.2, offset, rotation: UPRIGHT };
      made.add({
        ...spec,
        shape: 'box',
        material: 'wood',
        position: [-1, 0.1, 0],
        velocity: [3, 0, 0],
      });
      made.add({
        ...spec,
        shape: 'vertebra',
        material: 'bone',
        position: [1, 0, 0.05],
        velocity: [-1, 0, 0],
      });
      const before = made.measure();
      run(made, 2);
      const after = made.measure();
      expect(made.impacts).toBeGreaterThanOrEqual(2);
      const scale = Math.abs(before['momentumX']);
      // Rapier calcula en 32 bits: unas partes en 10⁷.
      for (const axis of ['momentumX', 'momentumY', 'momentumZ']) {
        expect(Math.abs(after[axis] - before[axis]) / scale).toBeLessThan(1e-5);
      }
      expect(after['kinetic']).toBeLessThan(before['kinetic']);
    }
  });

  it('girando libre, el centro de masa va en línea recta y el geométrico lo rodea', async () => {
    const made = await world({ gravity: 0 });
    const body = made.add({
      shape: 'cylinder',
      material: 'glass',
      size: 0.2,
      offset: 0.6,
      position: [0, 0, 0],
      velocity: [1, 0, 0],
      spin: [0, 0, 4],
      rotation: UPRIGHT,
    });
    const [x0, y0, z0] = body.position;
    expect(x0).toBeCloseTo(body.mass.center[0], 10);
    const energy = made.measure()['kinetic'];
    run(made, 3);
    expect(body.position[0]).toBeCloseTo(x0 + 3, 3);
    expect(body.position[1]).toBeCloseTo(y0, 3);
    expect(body.position[2]).toBeCloseTo(z0, 3);
    expect(made.measure()['kinetic'] / energy).toBeCloseTo(1, 3);
  });

  it('una esfera descentrada acaba con el peso abajo', async () => {
    const made = await world({ tray: 3, rollingDamping: 1 });
    const body = made.add({
      shape: 'sphere',
      material: 'rubber',
      size: 0.25,
      offset: 0.5,
      position: [0, 0.25, 0],
      rotation: UPRIGHT,
    });
    run(made, 20);
    const [x, y, z, w] = body.rotation;
    // La componente vertical del eje x local, que es hacia donde está el peso.
    expect(2 * (x * y + z * w)).toBeLessThan(-0.99);
  });

  it('cuenta un golpe al caer y ninguno en reposo', async () => {
    const made = await world({ tray: 2 });
    const hits: RigidBodyState[] = [];
    made.onImpact = ({ body }) => hits.push(body);
    made.add({
      shape: 'box',
      material: 'bone',
      size: 0.2,
      position: [0, 0.8, 0],
      rotation: UPRIGHT,
    });
    run(made, 3);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    const settled = made.impacts;
    run(made, 3);
    expect(made.impacts).toBe(settled);
    expect(made.measure()['kinetic']).toBeLessThan(1e-4);
  });

  it('respeta el límite y saca al más antiguo', async () => {
    const made = await world({ limit: 3 });
    for (let i = 0; i < 5; i++) {
      made.add({ shape: 'sphere', material: 'wood', size: 0.1, position: [i, 0, 0] });
    }
    expect(made.bodies.map((body) => body.id)).toEqual([3, 4, 5]);
    made.limit = 1;
    expect(made.bodies.map((body) => body.id)).toEqual([5]);
    made.clear();
    expect(made.measure()['bodies']).toBe(0);
  });

  it('la misma semilla da lo mismo', async () => {
    const play = async (): Promise<number[]> => {
      const made = await world({ tray: 1, rng: createRng(11) });
      for (let i = 0; i < 12; i++) {
        made.add({
          shape: i % 2 ? 'vertebra' : 'cylinder',
          material: 'wood',
          size: 0.15,
          position: [0, 0.3 + 0.4 * i, 0],
        });
      }
      run(made, 3);
      return made.bodies.flatMap((body) => [...body.position, ...body.rotation]);
    };
    expect(await play()).toEqual(await play());
  });
});

describe('propiedades de masa', () => {
  it('una esfera pareja da m = ρV e I = 2mr²/5', () => {
    const { mass, inertia, center } = massProperties('sphere', 'steel', 0.2);
    expect(mass).toBeCloseTo(RIGID_MATERIALS.steel.density * (4 / 3) * Math.PI * 0.008, 9);
    inertia.forEach((i) => expect(i).toBeCloseTo(0.4 * mass * 0.04, 9));
    expect(center).toEqual([0, 0, 0]);
  });

  it('descentrar es mover una parte de la masa a un punto', () => {
    const offset = 0.6;
    const even = massProperties('sphere', 'wood', 0.3);
    const odd = massProperties('sphere', 'wood', 0.3, offset);
    const m = even.mass;
    const c = offset * 0.3;
    expect(odd.mass).toBe(m);
    expect(odd.center[0]).toBeCloseTo(c, 12);
    // Ejes paralelos a mano: el resto parejo a −c y el punto a 0.3 − c del nuevo centro.
    const manual =
      (1 - offset) * even.inertia[1] + (1 - offset) * m * c * c + offset * m * (0.3 - c) ** 2;
    expect(odd.inertia[1]).toBeCloseTo(manual, 9);
    expect(odd.inertia[0]).toBeCloseTo((1 - offset) * even.inertia[0], 9);
  });

  it('rechaza medidas imposibles', () => {
    expect(() => massProperties('box', 'wood', 0)).toThrow(RangeError);
    expect(() => massProperties('box', 'wood', 0.2, 0.9)).toThrow(RangeError);
  });
});
