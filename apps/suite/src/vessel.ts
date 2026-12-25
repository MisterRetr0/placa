/**
 * El frasco del laboratorio vacío: esferas que orbitan un núcleo, atraídas hacia el
 * centro, y chocan con él, con la pared y entre sí :D
 *
 * La atracción es la de un resorte (a = −pull·x) y se integra con Verlet de velocidad.
 * Los choques son perfectamente elásticos, con masa proporcional a r³.
 *
 * Aproximación: el choque se resuelve cuando ya hay un poco de traslape (a lo más lo
 * que se avanza en un paso) y no se corrige la posición; sin giro ni rozamiento :C
 * Unidades: metros, segundos y kilogramos.
 */
import type { Rng, Simulation } from '@placa/core';

export interface VesselOptions {
  /** Cuántas esferas. Por defecto 7. */
  count?: number;
  /** Radio del núcleo fijo, en m. 0 lo quita. Por defecto 0.9. */
  core?: number;
  /** Radio de la pared, en m. Por defecto 3.1. */
  wall?: number;
  /** Atracción hacia el centro, en 1/s². Por defecto 0.7. */
  pull?: number;
}

export interface Ball {
  /** Radio en m. */
  readonly radius: number;
  /** Masa en kg. */
  readonly mass: number;
  readonly position: [number, number, number];
  readonly velocity: [number, number, number];
}

/** Contra qué chocó. */
export type Surface = 'core' | 'wall' | 'ball';

export class Vessel implements Simulation {
  readonly balls: Ball[] = [];
  readonly core: number;
  readonly wall: number;
  /** Se puede cambiar en cualquier momento, en 1/s². */
  pull: number;
  /** Se llama en el mismo paso del contacto, con la rapidez del golpe en m/s. */
  onContact: (ball: number, surface: Surface, speed: number) => void = () => {};

  constructor(rng: Rng, options: VesselOptions = {}) {
    const { count = 7, core = 0.9, wall = 3.1, pull = 0.7 } = options;
    this.core = core;
    this.wall = wall;
    this.pull = pull;
    for (let i = 0; i < count; i++) {
      const radius = 0.2 + 0.24 * rng();
      // Repartidas en el anillo, para que no nazcan encimadas : )
      const angle = (i / count) * 2 * Math.PI;
      const reach = core + radius + 0.25 + rng() * Math.max(0, wall - core - 2 * radius - 0.6);
      const tilt = (rng() - 0.5) * 1.1;
      // Alrededor de la órbita circular (v = r·√pull), unas en cada sentido. En este campo
      // todas tardan lo mismo en dar la vuelta: si giraran juntas no se toparían nunca :o
      const speed = (i % 2 ? -1 : 1) * reach * Math.sqrt(pull) * (0.45 + 0.75 * rng());
      const x = reach * Math.cos(angle);
      const z = reach * Math.sin(angle);
      this.balls.push({
        radius,
        mass: radius ** 3,
        position: [x, tilt, z],
        velocity: [-speed * Math.sin(angle), (rng() - 0.5) * 0.8, speed * Math.cos(angle)],
      });
    }
  }

  step(dt: number): void {
    this.kick(dt / 2);
    for (const { position: x, velocity: v } of this.balls) {
      x[0] += v[0] * dt;
      x[1] += v[1] * dt;
      x[2] += v[2] * dt;
    }
    this.kick(dt / 2);
    // Con la velocidad ya completa: así el choque no cambia la energía ni un poco : )
    this.collide();
  }

  /** `energy` en J (cinética más la del campo) y `speed`, la rapidez media en m/s. */
  measure(): Record<string, number> {
    let energy = 0;
    let speed = 0;
    for (const { mass, position: x, velocity: v } of this.balls) {
      const v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
      energy += 0.5 * mass * (v2 + this.pull * (x[0] * x[0] + x[1] * x[1] + x[2] * x[2]));
      speed += Math.sqrt(v2);
    }
    return { energy, speed: speed / Math.max(1, this.balls.length) };
  }

  private kick(dt: number): void {
    const k = this.pull * dt;
    for (const { position: x, velocity: v } of this.balls) {
      v[0] -= k * x[0];
      v[1] -= k * x[1];
      v[2] -= k * x[2];
    }
  }

  private collide(): void {
    const { balls, core, wall } = this;
    for (let i = 0; i < balls.length; i++) {
      const { radius, position: x } = balls[i];
      const distance = Math.hypot(x[0], x[1], x[2]);
      if (distance > wall - radius) this.bounce(i, distance, -1, 'wall');
      else if (core > 0 && distance < core + radius) this.bounce(i, distance, 1, 'core');
      for (let j = i + 1; j < balls.length; j++) this.exchange(i, j);
    }
  }

  /** Rebote contra una superficie centrada en el origen. `out` es 1 si empuja hacia afuera. */
  private bounce(i: number, distance: number, out: 1 | -1, surface: Surface): void {
    if (distance === 0) return;
    const { position: x, velocity: v } = this.balls[i];
    const radial = (v[0] * x[0] + v[1] * x[1] + v[2] * x[2]) / distance;
    if (radial * out >= 0) return; // ya va de salida
    for (let a = 0; a < 3; a++) v[a] -= (2 * radial * x[a]) / distance;
    this.onContact(i, surface, Math.abs(radial));
  }

  private exchange(i: number, j: number): void {
    const a = this.balls[i];
    const b = this.balls[j];
    const n = [0, 1, 2].map((k) => b.position[k] - a.position[k]);
    const distance = Math.hypot(n[0], n[1], n[2]);
    if (distance >= a.radius + b.radius || distance === 0) return;
    let closing = 0;
    for (let k = 0; k < 3; k++) closing += ((a.velocity[k] - b.velocity[k]) * n[k]) / distance;
    if (closing <= 0) return;
    const impulse = (2 * closing) / (1 / a.mass + 1 / b.mass);
    for (let k = 0; k < 3; k++) {
      a.velocity[k] -= (impulse / a.mass) * (n[k] / distance);
      b.velocity[k] += (impulse / b.mass) * (n[k] / distance);
    }
    this.onContact(i, 'ball', closing);
    this.onContact(j, 'ball', closing);
  }
}
