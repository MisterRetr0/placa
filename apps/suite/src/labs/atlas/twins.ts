/**
 * El péndulo elegido y sus gemelos, colgados del mismo clavo : )
 *
 * Son `DoublePendulum` de 64 bits con el paso de referencia, 1/2000 s: aquí la diferencia
 * inicial puede ser de una millonésima de grado y tiene que ser esa, no la del redondeo.
 */
import { FixedStepper } from '@placa/core';
import { DoublePendulum, wrapAngle } from '@placa/physics';
import { apart, DEGREE, smooth, SPLIT } from './rules.js';

/** Segundos en llegar a la postura del nuevo arranque antes de soltarse. */
const PLACING = 0.45;

export interface Pose {
  a: number;
  b: number;
}

export class Twins {
  /** Dónde está cada uno, en radianes. El primero es el elegido. */
  readonly poses: Pose[] = [];
  /** Segundos desde que se soltaron. */
  time = 0;
  /** Segundos que siguieron juntos, o nada si todavía lo están. */
  split: number | undefined;
  private pendulums: DoublePendulum[] = [];
  private from: Pose[] = [];
  private placing = 1;
  /** Radianes entre un gemelo y el siguiente. */
  private gap = 0.01 * DEGREE;
  private readonly stepper = new FixedStepper(1 / 2000, 500);
  private readonly tick = (dt: number): void => {
    for (const pendulum of this.pendulums) pendulum.step(dt);
    this.time += dt;
  };

  /**
   * Los lleva al arranque y los suelta. Con `glide` van hasta ahí desde donde estaban; sin él
   * aparecen puestos.
   */
  release(options: { start: Pose; count: number; gap: number; glide: boolean }): void {
    const { start, count, gap, glide } = options;
    this.gap = gap;
    this.time = 0;
    this.split = undefined;
    // La diferencia va en la varilla de arriba, la mitad a cada lado del que se eligió.
    this.pendulums = Array.from(
      { length: count },
      (_, i) => new DoublePendulum(start.a + this.offset(i), start.b),
    );
    this.from = this.pendulums.map((pendulum, i) => {
      const at = this.poses[i] ?? this.poses[0] ?? pendulum;
      return { a: at.a, b: at.b };
    });
    this.placing = glide ? 0 : 1;
    this.poses.length = count;
    this.pose();
  }

  /** Dónde arranca el gemelo `i` respecto al elegido, en radianes: 0, 1, −1, 2, −2… */
  private offset(i: number): number {
    return (i % 2 ? 1 : -1) * Math.ceil(i / 2) * this.gap;
  }

  get released(): boolean {
    return this.placing >= 1;
  }

  update(dt: number): void {
    if (this.placing < 1) {
      this.placing = Math.min(1, this.placing + dt / PLACING);
    } else {
      this.stepper.advance(dt, this.tick);
      if (this.split === undefined && this.separation() > SPLIT) this.split = this.time;
    }
    this.pose();
  }

  private pose(): void {
    const t = smooth(this.placing);
    this.pendulums.forEach(({ a, b }, i) => {
      const from = this.from[i];
      const pose = (this.poses[i] ??= { a, b });
      pose.a = this.released ? a : from.a + wrapAngle(a - from.a) * t;
      pose.b = this.released ? b : from.b + wrapAngle(b - from.b) * t;
    });
  }

  /** Radianes entre el elegido y el gemelo que más se alejó. */
  separation(): number {
    const [first, ...rest] = this.pendulums;
    return rest.reduce((most, { a, b }) => Math.max(most, apart(a, b, first.a, first.b)), 0);
  }

  /** Cuántas veces creció la separación, en el gemelo que más creció. */
  growth(): number {
    const [first, ...rest] = this.pendulums;
    return rest.reduce((most, { a, b }, i) => {
      const before = Math.abs(this.offset(i + 1));
      return Math.max(most, apart(a, b, first.a, first.b) / before);
    }, 0);
  }

  /** Altura de la punta, de −1 (abajo) a 1 (arriba), y su rapidez en m/s. */
  tip(i: number): { height: number; speed: number } {
    const { a, b } = this.poses[i];
    const height = -(Math.cos(a) + Math.cos(b)) / 2;
    if (!this.released) return { height, speed: 0 };
    const { wa, wb, rod } = this.pendulums[i];
    const x = wa * Math.cos(a) + wb * Math.cos(b);
    const y = wa * Math.sin(a) + wb * Math.sin(b);
    return { height, speed: rod * Math.hypot(x, y) };
  }

  get size(): number {
    return this.pendulums.length;
  }
}
