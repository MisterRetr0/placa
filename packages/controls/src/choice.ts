/**
 * Elegir una entre varias : )
 *
 * Es un `<select>` nativo: el teclado, el lector de pantalla y la lista del teléfono
 * ya vienen hechos.
 */
import { el, root, uniqueId } from './dom.js';

export interface ChoiceOptions {
  label: string;
  options: readonly { readonly id: string; readonly label: string }[];
  /** El `id` de la opción inicial. */
  value: string;
  /** Solo se llama cuando cambia la persona, no con `set`. */
  onChange?: (value: string) => void;
}

export interface Choice {
  readonly element: HTMLElement;
  readonly value: string;
  set(value: string): void;
  dispose(): void;
}

export function createChoice(options: ChoiceOptions): Choice {
  const element = root('div', 'choice');
  const label = el('label', 'placa-label', options.label);
  const select = el('select', 'placa-select');
  select.id = uniqueId('choice');
  label.htmlFor = select.id;
  for (const option of options.options) select.add(new Option(option.label, option.id));
  select.value = options.value;
  element.append(label, select);

  const abort = new AbortController();
  select.addEventListener('change', () => options.onChange?.(select.value), {
    signal: abort.signal,
  });

  return {
    element,
    get value() {
      return select.value;
    },
    set(value) {
      select.value = value;
    },
    dispose() {
      abort.abort();
      element.remove();
    },
  };
}
