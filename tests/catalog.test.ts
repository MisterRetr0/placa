/** El catálogo de laboratorios: qué deja entrar, en qué orden y qué abre : ) */
import { describe, expect, it } from 'vitest';
import { createCatalog } from '../apps/suite/src/catalog.ts';
import type { LabDefinition, Param } from '../apps/suite/src/lab.ts';
import frasco from '../apps/suite/src/labs/frasco/index.ts';

/** Una definición inventada: el catálogo no sabe nada de ella. */
function toy(id: string, extra: Partial<LabDefinition> = {}): LabDefinition {
  return {
    id,
    name: id,
    order: 10,
    blurb: 'De juguete.',
    description: 'Nada.',
    params: [],
    camera: { distance: 8 },
    create: () => ({ update: () => {}, readouts: () => [], dispose: () => {} }),
    ...extra,
  };
}

const knob: Param = { kind: 'knob', id: 'k', label: 'K', min: 0, max: 1, step: 0.1, value: 0.5 };
const choice: Param = {
  kind: 'choice',
  id: 'c',
  label: 'C',
  options: [{ id: 'a', label: 'A' }],
  value: 'a',
};

describe('catálogo', () => {
  it('una definición nueva entra sin más, en su lugar', () => {
    const catalog = createCatalog([frasco, toy('juguete', { params: [knob, choice] })]);
    expect(catalog.labs.map((lab) => lab.id)).toEqual(['juguete', 'frasco']);
  });

  it('a igual orden decide el nombre, sin importar cómo llegaron', () => {
    const catalog = createCatalog([toy('b'), toy('c', { order: 1 }), toy('a')]);
    expect(catalog.labs.map((lab) => lab.id)).toEqual(['c', 'a', 'b']);
  });

  it('un id desconocido o vacío abre el primero', () => {
    const catalog = createCatalog([toy('a'), toy('b')]);
    expect(catalog.resolve('b').id).toBe('b');
    expect(catalog.resolve('no-existe').id).toBe('a');
    expect(catalog.resolve('').id).toBe('a');
  });

  it.each<[string, LabDefinition[]]>([
    ['sin laboratorios', []],
    ['ids repetidos', [toy('a'), toy('a')]],
    ['id con espacios', [toy('Mi laboratorio')]],
    ['parámetros repetidos', [toy('a', { params: [knob, knob] })]],
    ['valor fuera de rango', [toy('a', { params: [{ ...knob, value: 2 }] })]],
    ['rango al revés', [toy('a', { params: [{ ...knob, min: 2 }] })]],
    ['escalón cero', [toy('a', { params: [{ ...knob, step: 0 }] })]],
    ['elección que no existe', [toy('a', { params: [{ ...choice, value: 'z' }] })]],
    [
      'botones repetidos',
      [
        toy('a', {
          actions: [
            { id: 'x', label: 'X' },
            { id: 'x', label: 'Y' },
          ],
        }),
      ],
    ],
    ['cámara sin distancia', [toy('a', { camera: { distance: 0 } })]],
  ])('rechaza %s', (_name, definitions) => {
    expect(() => createCatalog(definitions)).toThrow();
  });
});
