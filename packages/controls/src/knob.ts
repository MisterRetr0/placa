/**
 * Perilla de metal :D
 *
 * Arriba se gira arrastrando (arriba o a la derecha suben) y debajo hay un
 * `<input type="range">` de verdad, que es quien manda para el teclado y el
 * lector de pantalla. La luz del metal no gira; solo gira la marca.
 */
import { el, root, uniqueId } from './dom.js';
import {
  assertRange,
  decimalsOf,
  dragValue,
  formatValue,
  magnetize,
  snapToStep,
  valueToAngle,
  type Detent,
  type Range,
} from './math.js';

export interface KnobOptions extends Range {
  label: string;
  /** Valor inicial, en la unidad del parámetro. */
  value: number;
  /** Unidad que acompaña al número, por ejemplo "m/s²". */
  unit?: string;
  format?: (value: number) => string;
  /** Valores con nombre a los que se imanta al arrastrar. Con las flechas se pasa de largo. */
  detents?: readonly Detent[];
  /** Solo se llama cuando cambia la persona, no con `set`. */
  onChange?: (value: number) => void;
}

export interface Knob {
  readonly element: HTMLElement;
  readonly value: number;
  set(value: number): void;
  dispose(): void;
}

export function createKnob(options: KnobOptions): Knob {
  assertRange(options);
  const { min, max, step, unit, format, onChange, detents = [] } = options;
  const range: Range = { min, max, step };
  const decimals = Math.min(100, decimalsOf(step));

  const element = root('div', 'knob');
  const label = el('label', 'placa-label', options.label);
  const dial = el('div', 'placa-dial');
  dial.setAttribute('aria-hidden', 'true');
  const rotor = el('div', 'placa-rotor');
  rotor.append(el('span', 'placa-mark'));
  dial.append(rotor);

  const input = el('input', 'placa-range');
  input.type = 'range';
  input.id = uniqueId('knob');
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  label.htmlFor = input.id;

  // El lector ya recibe el texto por aria-valuetext; esto es para los ojos : )
  const shown = el('span', 'placa-number');
  shown.setAttribute('aria-hidden', 'true');
  element.append(label, dial, input, shown);

  let value = min;
  const set = (next: number): void => {
    value = snapToStep(next, range);
    let text = formatValue(value, decimals, unit, format);
    const named = detents.find((detent) => detent.value === value);
    if (named) text += ` · ${named.label}`;
    input.value = String(value);
    input.setAttribute('aria-valuetext', text);
    shown.textContent = text;
    rotor.style.transform = `rotate(${valueToAngle(value, range)}deg)`;
  };
  const change = (next: number): void => {
    const before = value;
    set(next);
    if (value !== before) onChange?.(value);
  };

  const abort = new AbortController();
  const { signal } = abort;
  let drag: { pointer: number; x: number; y: number; start: number } | undefined;

  // Un imán en el teclado sería una trampa: de él no se saldría con las flechas :o
  let typing = false;
  input.addEventListener('keydown', () => (typing = true), { signal });
  input.addEventListener('pointerdown', () => (typing = false), { signal });
  input.addEventListener(
    'input',
    () => {
      const next = Number(input.value);
      change(typing ? next : magnetize(next, detents, range));
    },
    { signal },
  );
  dial.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      // La captura mantiene el giro aunque el dedo salga de la perilla :D
      dial.setPointerCapture(event.pointerId);
      input.focus({ preventScroll: true });
      drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, start: value };
    },
    { signal },
  );
  dial.addEventListener(
    'pointermove',
    (event) => {
      if (drag?.pointer !== event.pointerId) return;
      const dragged = dragValue(drag.start, event.clientX - drag.x, event.clientY - drag.y, range);
      change(magnetize(dragged, detents, range));
    },
    { signal },
  );
  const release = (event: PointerEvent): void => {
    if (drag?.pointer === event.pointerId) drag = undefined;
  };
  dial.addEventListener('pointerup', release, { signal });
  dial.addEventListener('pointercancel', release, { signal });
  dial.addEventListener('lostpointercapture', release, { signal });

  set(options.value);

  return {
    element,
    get value() {
      return value;
    },
    set,
    dispose() {
      abort.abort();
      element.remove();
    },
  };
}
