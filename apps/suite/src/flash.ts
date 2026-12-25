/**
 * Freno de destellos : )
 *
 * WCAG 2.3.1 permite como mucho tres destellos por segundo. El reloj que manda es el
 * de la persona, no el de la simulación: acelerar el tiempo no puede acelerar la luz.
 */
const MIN_GAP = 0.4; // s; con 0.4 s no caben más de tres en ningún segundo

export class FlashLimiter {
  private last = -Infinity;

  /** `now` en segundos reales. Dice si ahora se puede encender, y lo anota. */
  allow(now: number): boolean {
    if (now - this.last < MIN_GAP) return false;
    this.last = now;
    return true;
  }
}
