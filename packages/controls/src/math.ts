/**
 * La matemática de los mandos, sin DOM :D
 *
 * Valores, escalones y ángulos. Todo es puro, así que se prueba en Node.
 */

/** Ángulo de una perilla en su mínimo, en grados desde las doce (sentido horario). */
export const MIN_ANGLE = -135;
/** Ángulo en su máximo, en grados. Quedan 90° libres abajo, como en un aparato : ) */
export const MAX_ANGLE = 135;
/** Píxeles de arrastre que recorren todo el rango, en px CSS. */
export const DRAG_PIXELS = 200;

export interface Range {
  /** Extremo inferior, en la unidad del parámetro. */
  min: number;
  /** Extremo superior, en la unidad del parámetro. Debe ser mayor que `min`. */
  max: number;
  /** Escalón, en la unidad del parámetro. Debe ser positivo. */
  step: number;
}

export function assertRange({ min, max, step }: Range): void {
  if (![min, max, step].every(Number.isFinite) || max <= min || step <= 0) {
    throw new RangeError(`Rango imposible: min=${min}, max=${max}, step=${step}`);
  }
}

/** Cuántos decimales escritos tiene un número, también en notación 1e-7. */
export function decimalsOf(x: number): number {
  const [digits, exponent = '0'] = String(x).split('e');
  const fraction = digits.split('.')[1]?.length ?? 0;
  return Math.max(0, fraction - Number(exponent));
}

/**
 * Lleva un valor al escalón más cercano contando desde `min`, igual que un
 * `<input type="range">`. Si `max` no cae en un escalón, se queda en el último.
 */
export function snapToStep(value: number, { min, max, step }: Range): number {
  if (Number.isNaN(value)) return min;
  const clamped = Math.min(max, Math.max(min, value));
  const last = Math.floor((max - min) / step + 1e-9);
  const index = Math.min(last, Math.round((clamped - min) / step));
  // Redondeo decimal para que 0.1 * 3 no salga 0.30000000000000004 :o
  const decimals = Math.min(100, Math.max(decimalsOf(step), decimalsOf(min)));
  return Number((min + index * step).toFixed(decimals));
}

/** Un valor con nombre al que la perilla se imanta. */
export interface Detent {
  /** En la unidad del parámetro. Debe caer en un escalón. */
  value: number;
  label: string;
}

/** Hasta dónde llega el imán, como fracción del rango. */
export const MAGNET_REACH = 0.03;

/** El imán más cercano si está a su alcance; si no, el valor tal cual : ) */
export function magnetize(value: number, detents: readonly Detent[], { min, max }: Range): number {
  let best = value;
  let gap = MAGNET_REACH * (max - min);
  for (const detent of detents) {
    const distance = Math.abs(value - detent.value);
    if (distance <= gap) {
      gap = distance;
      best = detent.value;
    }
  }
  return best;
}

/** Valor a ángulo de la marca, en grados. */
export function valueToAngle(value: number, { min, max }: Range): number {
  const t = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return MIN_ANGLE + t * (MAX_ANGLE - MIN_ANGLE);
}

/** Ángulo en grados a valor, ya en su escalón. */
export function angleToValue(angle: number, range: Range): number {
  const t = (angle - MIN_ANGLE) / (MAX_ANGLE - MIN_ANGLE);
  return snapToStep(range.min + t * (range.max - range.min), range);
}

/**
 * Valor tras arrastrar desde `start`. Arriba y a la derecha suben; `dx` y `dy`
 * son los píxeles desde que se apoyó el puntero (y crece hacia abajo).
 * Se calcula siempre desde el inicio para que el redondeo no se acumule : )
 */
export function dragValue(start: number, dx: number, dy: number, range: Range): number {
  return snapToStep(start + ((dx - dy) / DRAG_PIXELS) * (range.max - range.min), range);
}

/** Texto de un valor con su unidad. Lo que no es un número se muestra como raya. */
export function formatValue(
  value: number,
  decimals: number,
  unit?: string,
  format?: (value: number) => string,
): string {
  if (!format && !Number.isFinite(value)) return '—';
  const text = format ? format(value) : value.toFixed(decimals);
  return unit ? `${text} ${unit}` : text;
}
