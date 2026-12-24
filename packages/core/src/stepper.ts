/**
 * Paso de tiempo fijo :D
 *
 * La pantalla va a 60, 120 o 30 cuadros por segundo, pero la física no debe
 * enterarse. Acumulamos el tiempo real y lo gastamos en pasos idénticos.
 */
export class FixedStepper {
  private pending = 0;

  constructor(
    readonly dt: number,
    /** Tope por cuadro: evita la "espiral de la muerte" cuando el equipo no alcanza :C */
    private readonly maxSteps = 60,
  ) {}

  /** Avanza `elapsed` segundos llamando `step` las veces que haga falta. */
  advance(elapsed: number, step: (dt: number) => void): void {
    this.pending += elapsed;
    let count = Math.floor(this.pending / this.dt + 1e-9);
    if (count > this.maxSteps) {
      // Mejor ir lento que explotar :o
      count = this.maxSteps;
      this.pending = count * this.dt;
    }
    for (let i = 0; i < count; i++) step(this.dt);
    this.pending -= count * this.dt;
  }
}
