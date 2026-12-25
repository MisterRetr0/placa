/**
 * Atlas del caos: todos los péndulos dobles a la vez, uno por píxel :D
 *
 * Aquí solo está la ficha; la escena y los cálculos se cargan al abrirlo.
 */
import type { LabDefinition } from '../../lab.js';
import { CAMERA, DIFFERENCES, RANGES, ZOOMS } from './rules.js';

const atlas: LabDefinition = {
  id: 'atlas',
  name: 'Atlas del caos',
  order: 15,
  blurb:
    'Cada punto del mapa es un péndulo doble con otro arranque. Lo liso es orden; lo granulado, caos. Toca uno para soltarlo con sus gemelos.',
  description:
    'Un mapa cuadrado que empieza liso y se vuelve granulado por zonas. Al lado, el péndulo elegido, de centro teñido, y sus gemelos, que empiezan juntos y se separan.',
  params: [
    { kind: 'knob', id: 'upper', label: 'Varilla de arriba', ...RANGES.upper, unit: '°' },
    { kind: 'knob', id: 'lower', label: 'Varilla de abajo', ...RANGES.lower, unit: '°' },
    { kind: 'knob', id: 'twins', label: 'Gemelos', ...RANGES.twins },
    {
      kind: 'choice',
      id: 'difference',
      label: 'Diferencia inicial',
      options: DIFFERENCES,
      value: '0.01',
    },
    { kind: 'choice', id: 'zoom', label: 'Aumento', options: ZOOMS, value: '1' },
  ],
  actions: [{ id: 'release', label: 'Soltar todos' }],
  camera: CAMERA,
  create: async (context) => {
    const { createAtlas } = await import('./scene.js');
    return createAtlas(context);
  },
};

export default atlas;
