/**
 * Péndulo doble: dos varillas iguales, dos masas iguales y muchísimo drama :o
 *
 * Es determinista, pero casi siempre imposible de predecir a largo plazo. Lo
 * bonito es el "casi": hay arranques que nunca se descontrolan : )
 */
import type { Simulation } from '@placa/core';

type State = readonly [a: number, b: number, wa: number, wb: number];

export class DoublePendulum implements Simulation {
  wa = 0;
  wb = 0;

  /** Ángulos desde la vertical (radianes); arranca en reposo. */
  constructor(
    public a: number,
    public b: number,
    public gravity = 9.81,
    readonly rod = 0.5,
  ) {}

  private rate([a, b, wa, wb]: State): State {
    const { gravity: g, rod: L } = this;
    const d = a - b;
    const den = L * (3 - Math.cos(2 * d));
    const da =
      -g * (3 * Math.sin(a) + Math.sin(a - 2 * b)) -
      2 * Math.sin(d) * L * (wb * wb + wa * wa * Math.cos(d));
    const db =
      2 * Math.sin(d) * (2 * wa * wa * L + 2 * g * Math.cos(a) + wb * wb * L * Math.cos(d));
    return [wa, wb, da / den, db / den];
  }

  /** Un paso RK4. */
  step(dt: number): void {
    const s: State = [this.a, this.b, this.wa, this.wb];
    const shift = (k: State, h: number): State => [
      s[0] + h * k[0],
      s[1] + h * k[1],
      s[2] + h * k[2],
      s[3] + h * k[3],
    ];
    const k1 = this.rate(s);
    const k2 = this.rate(shift(k1, dt / 2));
    const k3 = this.rate(shift(k2, dt / 2));
    const k4 = this.rate(shift(k3, dt));
    const next = (i: 0 | 1 | 2 | 3) => s[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    this.a = next(0);
    this.b = next(1);
    this.wa = next(2);
    this.wb = next(3);
  }

  /** Energía por unidad de masa. Aunque baile, esta no debe moverse : ) */
  energy(): number {
    const { a, b, wa, wb, gravity: g, rod: L } = this;
    const kinetic = L * L * (wa * wa + 0.5 * wb * wb + wa * wb * Math.cos(a - b));
    return kinetic + g * L * (2 * (1 - Math.cos(a)) + (1 - Math.cos(b)));
  }

  measure(): Record<string, number> {
    return { a: this.a, b: this.b, energy: this.energy() };
  }
}
