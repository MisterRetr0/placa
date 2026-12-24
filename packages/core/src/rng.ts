/**
 * Azar con semilla :D
 *
 * Todo el azar de la suite pasa por aquí. Misma semilla, mismo experimento:
 * si algo raro ocurre :o se puede volver a mirar tal cual.
 */
export type Rng = () => number;

/** Generador mulberry32: chiquito, rápido y suficiente para simular (no para criptografía :C). */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Número gaussiano (media 0, desviación 1) con Box-Muller : ) */
export function gaussian(rng: Rng): number {
  const u = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** Conteo de Poisson: cuántos eventos caen cuando se esperan `mean` : ) */
export function poisson(rng: Rng, mean: number): number {
  const limit = Math.exp(-mean);
  let count = 0;
  let product = rng();
  while (product > limit) {
    count++;
    product *= rng();
  }
  return count;
}
