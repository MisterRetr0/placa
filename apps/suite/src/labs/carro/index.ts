/**
 * Carro diferencial: dos ruedas motrices y una física que no siempre obedece :D
 *
 * Aquí solo está la ficha; la escena se carga al abrirlo.
 */
import type { KnobParam, LabDefinition } from '../../lab.js';
import { CAMERA, GROUND_CHOICES, RANGES } from './rules.js';

const knob = (
  id: keyof typeof RANGES | 'left' | 'right',
  label: string,
  range: { readonly min: number; readonly max: number },
  step: number,
  value: number,
  unit: string,
): KnobParam => ({ kind: 'knob', id, label, ...range, step, value, unit });

const carro: LabDefinition = {
  id: 'carro',
  name: 'Carro',
  order: 20,
  blurb:
    'El contorno hace lo que mandan las ruedas; el carro, lo que dejan el suelo, el peso y la gravedad.',
  description:
    'Un carro translúcido de dos ruedas recorre un terreno con colinas, junto a un contorno que sigue la cinemática ideal. Las ruedas se tiñen al resbalar.',
  params: [
    knob('left', 'Rueda izquierda', RANGES.wheel, 0.1, 0.9, 'm/s'),
    knob('right', 'Rueda derecha', RANGES.wheel, 0.1, 1.3, 'm/s'),
    {
      ...knob('gravity', 'Gravedad', RANGES.gravity, 0.01, 9.81, 'm/s²'),
      detents: [
        { value: 1.62, label: 'Luna' },
        { value: 3.72, label: 'Marte' },
        { value: 9.81, label: 'Tierra' },
        { value: 24.79, label: 'Júpiter' },
      ],
    },
    knob('relief', 'Relieve', RANGES.relief, 0.01, 0.15, 'm'),
    knob('mass', 'Masa', RANGES.mass, 1, 20, 'kg'),
    knob('comForward', 'Masa adelante', RANGES.comForward, 0.01, 0, 'm'),
    knob('comHeight', 'Masa arriba', RANGES.comHeight, 0.01, 0.1, 'm'),
    { kind: 'choice', id: 'ground', label: 'Suelo', value: 'asfalto', options: GROUND_CHOICES },
  ],
  actions: [{ id: 'reset', label: 'Reiniciar' }],
  camera: CAMERA,
  create: async (context) => {
    const { createRover } = await import('./scene.js');
    return createRover(context);
  },
};

export default carro;
