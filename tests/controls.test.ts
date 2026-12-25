/** La matemática de los mandos: escalones, ángulos y arrastre : ) */
import { describe, expect, it } from 'vitest';
import {
  angleToValue,
  assertRange,
  decimalsOf,
  DRAG_PIXELS,
  dragValue,
  formatValue,
  magnetize,
  MAX_ANGLE,
  MIN_ANGLE,
  snapToStep,
  valueToAngle,
} from '@placa/controls';

const range = { min: 0, max: 1, step: 0.1 };

describe('escalones', () => {
  it('redondea al escalón más cercano sin basura decimal', () => {
    expect(snapToStep(0.3000001, range)).toBe(0.3);
    expect(snapToStep(0.26, range)).toBe(0.3);
    expect(snapToStep(0.24, range)).toBe(0.2);
  });

  it('cuenta desde min, no desde cero', () => {
    expect(snapToStep(4, { min: 0.5, max: 10.5, step: 2 })).toBe(4.5);
  });

  it('recorta fuera de rango y lo que no es número', () => {
    expect(snapToStep(-3, range)).toBe(0);
    expect(snapToStep(Infinity, range)).toBe(1);
    expect(snapToStep(Number.NaN, range)).toBe(0);
  });

  it('no pasa del último escalón cuando max no cae en uno', () => {
    expect(snapToStep(10, { min: 0, max: 10, step: 3 })).toBe(9);
  });

  it('entiende escalones en notación científica', () => {
    expect(decimalsOf(1e-7)).toBe(7);
    expect(decimalsOf(2.5e-7)).toBe(8);
    expect(snapToStep(3.2e-7, { min: 0, max: 1e-6, step: 1e-7 })).toBe(3e-7);
  });

  it('rechaza rangos imposibles', () => {
    expect(() => assertRange({ min: 1, max: 1, step: 0.1 })).toThrow(RangeError);
    expect(() => assertRange({ min: 0, max: 1, step: 0 })).toThrow(RangeError);
  });
});

describe('ángulo y arrastre', () => {
  it('lleva los extremos y el centro a sus ángulos', () => {
    expect(valueToAngle(0, range)).toBe(MIN_ANGLE);
    expect(valueToAngle(0.5, range)).toBe(0);
    expect(valueToAngle(1, range)).toBe(MAX_ANGLE);
    expect(valueToAngle(7, range)).toBe(MAX_ANGLE);
  });

  it('ida y vuelta devuelve cada escalón', () => {
    for (let i = 0; i <= 10; i++) {
      const value = snapToStep(i / 10, range);
      expect(angleToValue(valueToAngle(value, range), range)).toBe(value);
    }
  });

  it('arriba y derecha suben, abajo e izquierda bajan', () => {
    expect(dragValue(0.5, 0, -DRAG_PIXELS / 5, range)).toBe(0.7);
    expect(dragValue(0.5, DRAG_PIXELS / 5, 0, range)).toBe(0.7);
    expect(dragValue(0.5, 0, DRAG_PIXELS / 5, range)).toBe(0.3);
    expect(dragValue(0.5, -DRAG_PIXELS, 0, range)).toBe(0);
  });
});

describe('texto', () => {
  it('pone decimales y unidad, y una raya si no hay número', () => {
    expect(formatValue(9.8, 1, 'm/s²')).toBe('9.8 m/s²');
    expect(formatValue(2, 0)).toBe('2');
    expect(formatValue(Number.NaN, 2, 's')).toBe('—');
    expect(formatValue(3, 2, undefined, (v) => `×${v}`)).toBe('×3');
  });
});

describe('imanes', () => {
  const planets = [
    { value: 1.62, label: 'Luna' },
    { value: 9.81, label: 'Tierra' },
  ];
  const gravity = { min: 1.6, max: 25, step: 0.01 };

  it('atrae lo que está cerca y deja en paz lo demás', () => {
    expect(magnetize(9.4, planets, gravity)).toBe(9.81);
    expect(magnetize(2, planets, gravity)).toBe(1.62);
    expect(magnetize(8, planets, gravity)).toBe(8);
    expect(magnetize(8, [], gravity)).toBe(8);
  });
});
