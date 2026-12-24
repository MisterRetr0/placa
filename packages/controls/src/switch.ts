/**
 * Interruptor de palanca : )
 *
 * Por dentro es un checkbox real con `role="switch"`; la posición y la palabra
 * dicen el estado, además del tinte.
 */
import { el, root } from './dom.js';

export interface SwitchOptions {
  label: string;
  value: boolean;
  /** Solo se llama cuando cambia la persona, no con `set`. */
  onChange?: (value: boolean) => void;
}

export interface Switch {
  readonly element: HTMLElement;
  readonly value: boolean;
  set(value: boolean): void;
  dispose(): void;
}

export function createSwitch(options: SwitchOptions): Switch {
  const element = root('label', 'switch');
  const input = el('input', 'placa-switch-input');
  input.type = 'checkbox';
  input.setAttribute('role', 'switch');
  input.checked = options.value;

  const track = el('span', 'placa-track');
  track.setAttribute('aria-hidden', 'true');
  track.append(el('span', 'placa-thumb'));
  const state = el('span', 'placa-state');
  state.setAttribute('aria-hidden', 'true');
  element.append(input, track, el('span', 'placa-label', options.label), state);

  const abort = new AbortController();
  input.addEventListener('change', () => options.onChange?.(input.checked), {
    signal: abort.signal,
  });

  return {
    element,
    get value() {
      return input.checked;
    },
    set(value) {
      input.checked = value;
    },
    dispose() {
      abort.abort();
      element.remove();
    },
  };
}
