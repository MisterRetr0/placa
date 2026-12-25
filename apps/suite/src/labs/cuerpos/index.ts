/**
 * Cuerpos y choques: formas con peso que se lanzan, suenan y se amontonan :D
 *
 * Aquí solo está la ficha; la escena y el motor de física se cargan al abrirlo.
 */
import type { LabDefinition } from '../../lab.js';
import { CAMERA, MATERIAL_CHOICES, OFFSET, SHAPE_CHOICES, SIZE } from './rules.js';

const cuerpos: LabDefinition = {
  id: 'cuerpos',
  name: 'Cuerpos',
  order: 40,
  blurb: 'Toca la placa para lanzar. Cada golpe suena según el peso y el material.',
  description:
    'Esferas, cajas, cilindros y vértebras translúcidas caen y chocan en una bandeja cuadriculada. El punto de cada una es su centro de masa.',
  params: [
    { kind: 'knob', id: 'size', label: 'Tamaño', ...SIZE, step: 0.01, value: 0.2, unit: 'm' },
    { kind: 'knob', id: 'offset', label: 'Descentre', ...OFFSET, step: 10, value: 0, unit: '%' },
    { kind: 'choice', id: 'shape', label: 'Forma', value: 'mix', options: SHAPE_CHOICES },
    { kind: 'choice', id: 'material', label: 'Material', value: 'mix', options: MATERIAL_CHOICES },
    { kind: 'switch', id: 'rain', label: 'Lluvia', value: true },
  ],
  actions: [
    { id: 'throw', label: 'Lanzar' },
    { id: 'clear', label: 'Vaciar' },
  ],
  camera: CAMERA,
  create: async (context) => {
    const { createBodies } = await import('./scene.js');
    return createBodies(context);
  },
};

export default cuerpos;
