/**
 * El contrato común y los barridos de parámetros :D
 *
 * Cualquier modelo que sepa avanzar y medirse se puede explorar en lote, sin
 * pantalla: en una terminal, en un servidor o en un cuaderno.
 */
export interface Simulation {
  /** Avanza `dt` segundos. */
  step(dt: number): void;
  /** Mediciones con nombre. Usa siempre las mismas claves : ) */
  measure(): Record<string, number>;
}

export interface SweepPlan<K extends string> {
  /** Valores a probar por parámetro; se recorren todas las combinaciones. */
  grid: Record<K, readonly number[]>;
  /** Crea un modelo nuevo para cada combinación. */
  create(point: Record<K, number>): Simulation;
  dt: number;
  steps: number;
}

/** Producto cartesiano de la rejilla. Crece rapidísimo, ojo :o */
export function combinations<K extends string>(
  grid: Record<K, readonly number[]>,
): Record<K, number>[] {
  const keys = Object.keys(grid) as K[];
  return keys.reduce<Record<K, number>[]>(
    (points, key) => points.flatMap((p) => grid[key].map((value) => ({ ...p, [key]: value }))),
    [{} as Record<K, number>],
  );
}

/** Corre todas las combinaciones, una fila por experimento. */
export function* sweep<K extends string>(plan: SweepPlan<K>): Generator<Record<string, number>> {
  for (const point of combinations(plan.grid)) {
    const model = plan.create(point);
    for (let i = 0; i < plan.steps; i++) model.step(plan.dt);
    yield { ...point, ...model.measure() };
  }
}

/** Filas a CSV, para abrir en Python, R o una hoja de cálculo : ) */
export function toCsv(rows: Iterable<Record<string, number>>): string {
  const list = [...rows];
  if (list.length === 0) return '';
  const keys = Object.keys(list[0]);
  return [keys.join(','), ...list.map((r) => keys.map((k) => r[k]).join(','))].join('\n') + '\n';
}
