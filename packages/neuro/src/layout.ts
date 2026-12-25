/**
 * Dónde poner cada unidad en el espacio :D
 *
 * Posiciones parejas y sin azar: la misma cantidad da siempre el mismo dibujo. Salen como
 * x, y, z seguidos, listas para un búfer de la tarjeta gráfica.
 *
 * Es una forma de mostrar, no anatomía: los modelos no saben dónde está cada neurona :C
 * Unidades: las de la escena.
 */

/** Ángulo áureo, en rad: el que mejor reparte puntos en una espiral. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Número plástico, x³ = x + 1: el áureo de dos dimensiones. */
const PLASTIC = 1.324717957244746;

/** `count` puntos repartidos por igual dentro de una bola de radio `radius`. */
export function ballLayout(count: number, radius: number): Float32Array {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // Raíz cúbica: cada capa recibe puntos según su volumen.
    const r = radius * Math.cbrt((i + 0.5) / count);
    const height = 1 - 2 * ((0.5 + i / PLASTIC) % 1);
    const turn = 2 * Math.PI * ((0.5 + i / PLASTIC ** 2) % 1);
    const flat = Math.sqrt(1 - height * height);
    out[3 * i] = r * flat * Math.cos(turn);
    out[3 * i + 1] = r * height;
    out[3 * i + 2] = r * flat * Math.sin(turn);
  }
  return out;
}

/** `count` puntos en un disco horizontal (y = 0): la espiral de los girasoles : ) */
export function fieldLayout(count: number, radius: number): Float32Array {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = radius * Math.sqrt((i + 0.5) / count);
    out[3 * i] = r * Math.cos(i * GOLDEN_ANGLE);
    out[3 * i + 2] = r * Math.sin(i * GOLDEN_ANGLE);
  }
  return out;
}
