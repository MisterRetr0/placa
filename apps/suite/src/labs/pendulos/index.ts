/**
 * Péndulos que pintan y tocan: cada uno da una oscilación más que su vecino :D
 *
 * Aquí solo está la ficha; la escena se carga al abrirla.
 */
import type { LabDefinition } from '../../lab.js';
import { CAMERA, MAX_PENDULUMS } from './rules.js';

const pendulos: LabDefinition = {
  id: 'pendulos',
  name: 'Péndulos',
  order: 10,
  blurb:
    'Cada péndulo da una oscilación más que su vecino por ciclo. Cada cruce es nota y queda escrito.',
  description:
    'Una fila de péndulos translúcidos forma serpientes y espirales sobre un disco que registra sus ángulos.',
  params: [
    {
      kind: 'knob',
      id: 'count',
      label: 'Cantidad',
      min: 8,
      max: MAX_PENDULUMS,
      step: 1,
      value: 21,
    },
    { kind: 'knob', id: 'angle', label: 'Ángulo', min: 20, max: 60, step: 1, value: 40, unit: '°' },
    {
      kind: 'knob',
      id: 'threshold',
      label: 'Umbral',
      min: -15,
      max: 15,
      step: 1,
      value: 0,
      unit: '°',
    },
    {
      kind: 'knob',
      id: 'tint',
      label: 'Tinte',
      min: 0.2,
      max: 1.5,
      step: 0.1,
      value: 0.5,
      unit: 's',
    },
    {
      kind: 'knob',
      id: 'gravity',
      label: 'Gravedad',
      min: 1.6,
      max: 25,
      step: 0.01,
      value: 9.81,
      unit: 'm/s²',
      detents: [
        { value: 1.62, label: 'Luna' },
        { value: 3.72, label: 'Marte' },
        { value: 9.81, label: 'Tierra' },
        { value: 24.79, label: 'Júpiter' },
      ],
    },
    {
      kind: 'knob',
      id: 'damping',
      label: 'Fricción',
      min: 0,
      max: 0.2,
      step: 0.005,
      value: 0,
      unit: '1/s',
    },
    {
      kind: 'choice',
      id: 'scale',
      label: 'Escala',
      value: 'pentatonic',
      options: [
        { id: 'pentatonic', label: 'Pentatónica' },
        { id: 'minorPentatonic', label: 'Pentatónica menor' },
        { id: 'major', label: 'Mayor' },
        { id: 'minor', label: 'Menor' },
        { id: 'dorian', label: 'Dórica' },
      ],
    },
  ],
  actions: [{ id: 'release', label: 'Soltar' }],
  camera: CAMERA,
  create: async (context) => {
    const { createPendulums } = await import('./scene.js');
    return createPendulums(context);
  },
};

export default pendulos;
