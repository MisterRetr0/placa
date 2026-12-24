/**
 * Ejemplo de investigación en lote :D
 *
 * ¿Cuánto acoplamiento hace falta para que 2000 ritmos se sincronicen?
 * Corre `npm run example:sync > sincronia.csv` y grafica `coupling` contra `order`.
 */
import { createRng, sweep, toCsv } from '@placa/core';
import { Kuramoto } from '@placa/neuro';

const rows = sweep({
  grid: { coupling: [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 6] },
  create: ({ coupling }) => new Kuramoto(2000, coupling, 1, createRng(1)),
  dt: 0.02,
  steps: 3000,
});
process.stdout.write(toCsv(rows));
