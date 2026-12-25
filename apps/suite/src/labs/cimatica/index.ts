/**
 * Cimática: la arena dibuja lo que la placa calla :D
 *
 * Aquí solo está la ficha; la escena y los cálculos se cargan al abrirlo.
 */
import type { LabDefinition } from '../../lab.js';
import { CAMERA, RANGES } from './rules.js';

const cimatica: LabDefinition = {
  id: 'cimatica',
  name: 'Cimática',
  order: 30,
  blurb:
    'La arena huye de lo que vibra y se queda donde la placa está quieta. Toca la placa para mover el apoyo.',
  description:
    'Una placa cuadrada vibra sobre un apoyo teñido y la arena se junta en líneas que dibujan una figura simétrica.',
  params: [
    { kind: 'knob', id: 'frequency', label: 'Frecuencia', ...RANGES.frequency, unit: 'Hz' },
    { kind: 'knob', id: 'force', label: 'Fuerza', ...RANGES.force, unit: 'g' },
    { kind: 'knob', id: 'thickness', label: 'Grosor', ...RANGES.thickness, unit: 'mm' },
    { kind: 'knob', id: 'driverX', label: 'Apoyo a lo ancho', ...RANGES.driver, unit: 'cm' },
    { kind: 'knob', id: 'driverY', label: 'Apoyo a lo largo', ...RANGES.driver, unit: 'cm' },
  ],
  actions: [{ id: 'scatter', label: 'Esparcir' }],
  camera: CAMERA,
  create: async (context) => {
    const { createCymatics } = await import('./scene.js');
    return createCymatics(context);
  },
};

export default cimatica;
