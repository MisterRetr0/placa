/**
 * El frasco: la demostración de imagen, sonido y mandos : )
 *
 * La física vive en `vessel.ts`; este archivo solo la mira, la suena y la ajusta.
 */
import { FixedStepper } from '@placa/core';
import { QUALITY } from '@placa/render';
import { noteFrequency } from '@placa/sound';
import { SphereGeometry } from 'three';
import type { LabContext, LabDefinition, LabInstance } from '../../lab.js';
import { Vessel, type Surface } from './vessel.js';

function create({ stage, sound, rng, values, flash }: LabContext): LabInstance {
  const vessel = new Vessel(rng, { pull: Number(values['pull']) });
  const stepper = new FixedStepper(1 / 240);

  // ── Cuerpos ─────────────────────────────────────────────────────────────────
  const geometries = [
    new SphereGeometry(vessel.core, 64, 40),
    ...vessel.balls.map(({ radius }) => new SphereGeometry(radius, 40, 26)),
  ];
  const core = stage.createBody({
    geometry: geometries[0],
    shell: { trabeculae: 1.7 },
    layers: [0.72, 0.5, 0.32],
  });
  const bodies = vessel.balls.map((_, i) =>
    stage.createBody({ geometry: geometries[i + 1], layers: [0.7, 0.48, 0.3] }),
  );
  const trails = bodies.map(() => stage.createTrail({ seconds: 6, points: 240 }));
  const dust = stage.createParticles({ inner: 1.5, outer: 4.6 });
  stage.add(dust, ...trails, core, ...bodies);
  const attractors = [
    { at: core, radius: vessel.core, depth: 2.4 },
    ...vessel.balls.map(({ radius }, i) => ({ at: bodies[i], radius, depth: 0.5 + 1.4 * radius })),
  ];

  // ── Contactos: nota y tinte en el mismo cuadro ──────────────────────────────
  let time = 0;
  let tinted = 0;
  let dye = 0;
  let contacts = 0;
  let silent = true;
  const lastNote = vessel.balls.map(() => -1);
  /** Las esferas chicas suenan más agudas. */
  const degrees = vessel.balls.map(({ radius }) => Math.round((0.46 - radius) * 30));

  vessel.onContact = (ball: number, surface: Surface, speed: number) => {
    contacts += 1;
    if (!silent && time - lastNote[ball] > 0.08) {
      lastNote[ball] = time;
      sound.strike({
        frequency: noteFrequency('pentatonic', degrees[ball] + (surface === 'core' ? -5 : 0), 330),
        velocity: Math.min(1, speed / 3),
        brightness: surface === 'ball' ? 0.75 : 0.4,
        decay: surface === 'core' ? 1.8 : 1,
      });
    }
    // Un solo tinte a la vez :D
    if (speed > 0.5 && flash()) {
      tinted = ball;
      dye = 1;
    }
  };

  function update(dt: number): void {
    stepper.advance(dt, (h) => {
      time += h;
      vessel.step(h);
    });
    vessel.balls.forEach(({ position }, i) => {
      bodies[i].position.set(...position);
      trails[i].push(bodies[i].position, dt);
      bodies[i].setDye(i === tinted ? dye : 0);
    });
    dye *= Math.exp(-3 * dt);
    core.rotation.y = time * 0.1;
    dust.time = time;
  }

  // Abre ya en movimiento, con las estelas dibujadas; en silencio, o sonaría todo de golpe.
  for (let i = 0; i < 360; i++) update(1 / 60);
  contacts = 0;
  silent = false;

  let trailSeconds = Number(values['trail']);
  let trailShare = QUALITY.medium.trail;
  const applyTrails = (): void => {
    for (const trail of trails) trail.setVisibleSeconds(trailSeconds * trailShare);
  };

  return {
    update,
    readouts: () => [
      { id: 'contacts', label: 'Contactos', value: contacts, digits: 0 },
      { id: 'energy', label: 'Energía', value: vessel.measure().energy, unit: 'J' },
    ],
    onParam(id, value) {
      if (id === 'pull') vessel.pull = Number(value);
      if (id === 'trail') {
        trailSeconds = Number(value);
        applyTrails();
      }
    },
    attractors: () => attractors,
    onQuality(settings) {
      dust.grains = settings.particles;
      core.setLayers(settings.layers);
      for (const body of bodies) body.setLayers(settings.layers);
      trailShare = settings.trail;
      applyTrails();
    },
    stats: () => ({ particles: dust.grains, contacts }),
    dispose() {
      for (const object of [dust, core, ...bodies, ...trails]) object.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}

const frasco: LabDefinition = {
  id: 'frasco',
  name: 'Frasco',
  // Es una demostración: los laboratorios del catálogo van antes : )
  order: 90,
  blurb: 'Esferas que orbitan un núcleo y chocan. Cada golpe es luz y nota.',
  description: 'Esferas translúcidas orbitan un núcleo esponjoso y chocan entre sí.',
  params: [
    {
      kind: 'knob',
      id: 'pull',
      label: 'Atracción',
      min: 0.1,
      max: 2.5,
      step: 0.1,
      value: 0.7,
      unit: '1/s²',
    },
    {
      kind: 'knob',
      id: 'trail',
      label: 'Estela',
      min: 0.5,
      max: 6,
      step: 0.5,
      value: 2.5,
      unit: 's',
    },
  ],
  camera: { distance: 11.5, polar: 1.05 },
  create,
};

export default frasco;
