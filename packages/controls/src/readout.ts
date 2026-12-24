/**
 * Lectura de una medida en vivo : )
 *
 * A propósito no tiene `aria-live`: cambia en cada cuadro y anunciarla dejaría
 * mudo todo lo demás. El lector de pantalla la lee cuando se navega hasta ella.
 */
import { el, root } from './dom.js';
import { formatValue } from './math.js';

export interface ReadoutOptions {
  label: string;
  /** Unidad que acompaña al número. */
  unit?: string;
  /** Sin esto se muestran dos decimales. */
  format?: (value: number) => string;
}

export interface Readout {
  readonly element: HTMLElement;
  set(value: number): void;
  dispose(): void;
}

export function createReadout({ label, unit, format }: ReadoutOptions): Readout {
  const element = root('div', 'readout');
  const shown = el('span', 'placa-number', '—');
  element.append(el('span', 'placa-label', label), shown);

  return {
    element,
    set(value) {
      const text = formatValue(value, 2, unit, format);
      // Solo se toca el DOM si el texto cambió; se llama 60 veces por segundo :o
      if (shown.textContent !== text) shown.textContent = text;
    },
    dispose() {
      element.remove();
    },
  };
}
