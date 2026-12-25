/**
 * El carro, su contorno ideal y el suelo que pisan : )
 *
 * La física es de `@placa/physics`; aquí se mira, se escucha y se cuenta lo que pasa.
 */
import { FixedStepper } from '@placa/core';
import { GROUNDS, TRACK_WIDTH, Vehicle, WHEEL_RADIUS, type Ground } from '@placa/physics';
import { Vector3 } from 'three';
import type { LabContext, LabInstance, ParamValue } from '../../lab.js';
import { createCar, createGhost, RIDE } from './body.js';
import {
  chirpTone,
  GROUND_CHOICES,
  motorTone,
  Rescue,
  sharesText,
  SlipTint,
  statusText,
  STEP,
} from './rules.js';
import { createTerrain } from './terrain.js';

/** Segundos que dura cada rastro con la calidad al máximo. */
const TRAIL = 7;
/** Rapidez con la que la cámara alcanza al carro, en 1/s. */
const FOLLOW = 5;

const groundOf = (id: ParamValue): Ground => {
  const label = GROUND_CHOICES.find((choice) => choice.id === id)?.label;
  const found = GROUNDS.find((ground) => ground.name === label);
  if (!found) throw new RangeError(`No hay suelo «${String(id)}»`);
  return found;
};

export function createRover({ stage, sound, values, rng }: LabContext): LabInstance {
  const model = new Vehicle({
    gravity: Number(values['gravity']),
    ground: groundOf(values['ground'] ?? 'asfalto'),
    relief: Number(values['relief']),
    left: Number(values['left']),
    right: Number(values['right']),
    comForward: Number(values['comForward']),
    comHeight: Number(values['comHeight']),
    mass: Number(values['mass']),
  });
  const { settings } = model;
  const stepper = new FixedStepper(STEP, 120);
  const tick = (dt: number): void => model.step(dt);
  const rescue = new Rescue();

  // ── Cuerpos ──────────────────────────────────────────────────────────────────
  const car = createCar(stage);
  const ghost = createGhost(stage);
  const terrain = createTerrain(stage, (x, z) => model.height(x, z));
  const trail = stage.createTrail({ seconds: TRAIL, points: 220, width: 4, light: 0.4 });
  const idealTrail = stage.createTrail({ seconds: TRAIL, points: 220, width: 2, light: 0.18 });
  stage.add(terrain.lines, trail, idealTrail, ghost.lines, car.root);

  const origin = new Vector3();
  const under = new Vector3();
  const goal = new Vector3();
  const scratch = car.root.clone(false);
  const axle: [number, number, number] = [0, 0, 0];
  const attractors = [{ at: car.root, radius: 0.55, depth: 0.35 }];

  // ── Sonido: un motor y un chirrido por rueda ─────────────────────────────────
  const sides = [0, 1].map((i) => ({
    index: i as 0 | 1,
    base: i === 0 ? 55 : 82,
    tint: new SlipTint(),
    motor: sound.voice({ frequency: i === 0 ? 55 : 82, level: 0 }),
    squeal: sound.voice({ frequency: 1300 + 60 * i, level: 0 }),
  }));
  const speedOf = (i: 0 | 1): number => (i === 0 ? settings.left : settings.right);
  /** Si hubo `update` desde el último cuadro: sin él hay pausa y todo calla. */
  let running = false;
  let silent = true;

  function hum(): void {
    for (const { index, base, tint, motor, squeal } of sides) {
      const engine = motorTone(speedOf(index), base);
      motor.set(engine.frequency, engine.level);
      const chirp = chirpTone(model.slip[index], tint.level, rng());
      squeal.set(chirp.frequency * (1 + 0.06 * index), chirp.level);
    }
    silent = false;
  }

  function hush(): void {
    if (silent) return;
    for (const { base, motor, squeal } of sides) {
      motor.set(base, 0);
      squeal.set(1300, 0);
    }
    silent = true;
  }

  // ── Escena ───────────────────────────────────────────────────────────────────
  let yawRate = 0;

  /** Lleva la escena a lo que dice el modelo; `dt` mueve ruedas, rastros y cámara. */
  function place(dt: number): void {
    model.pointToWorld([0, 0, 0], axle);
    origin.set(...axle);
    car.root.position.copy(origin);
    car.root.quaternion.set(...model.orientation);
    car.suspend(model.travel);
    for (const { index, tint } of sides) {
      const wheel = car.wheels[index];
      wheel.spin.rotation.z -= (speedOf(index) / WHEEL_RADIUS) * dt;
      wheel.setDye(tint.level);
    }
    car.root.updateMatrixWorld();
    const [x, y, z] = model.position;
    car.balance(
      settings.comForward,
      settings.comHeight,
      settings.mass,
      y - model.height(x, z),
      scratch,
    );

    const { ideal } = model;
    ghost.lines.position.set(ideal.x, model.height(ideal.x, ideal.z) + RIDE, ideal.z);
    ghost.lines.rotation.y = ideal.heading;
    terrain.follow(origin.x, origin.z);

    if (dt > 0) {
      under.set(origin.x, model.height(origin.x, origin.z) + 0.02, origin.z);
      trail.push(under, dt);
      under.set(ideal.x, model.height(ideal.x, ideal.z) + 0.02, ideal.z);
      idealTrail.push(under, dt);
    }
  }

  /** La cámara sigue moviendo solo su centro: girar y acercar siguen siendo de la persona. */
  function follow(dt: number): void {
    goal.set(origin.x, origin.y, origin.z);
    stage.orbit.target.lerp(goal, 1 - Math.exp(-FOLLOW * dt));
  }

  function restart(): void {
    model.reset();
    model.syncIdeal();
    rescue.reset();
    for (const { tint } of sides) tint.reset();
    trail.restart();
    idealTrail.restart();
    yawRate = 0;
    place(0);
    stage.orbit.target.copy(origin);
  }

  /** Metros entre el carro y su contorno ideal. */
  function separation(): number {
    const [x, , z] = model.pointToWorld([0, 0, 0], axle);
    return Math.hypot(x - model.ideal.x, z - model.ideal.z);
  }

  function advance(dt: number): void {
    stepper.advance(dt, tick);
    // Suavizado de 0.3 s: sobre piedras el giro instantáneo no se puede leer : )
    yawRate += (model.yawRate - yawRate) * (1 - Math.exp(-dt / 0.3));
    const help = rescue.update(dt, separation(), model.upright);
    if (help === 'reset') restart();
    else if (help === 'sync') {
      model.syncIdeal();
      idealTrail.restart();
    }
  }

  function update(dt: number): void {
    advance(dt);
    const now = performance.now() / 1000;
    for (const { index, tint } of sides) tint.update(model.slip[index], dt, now);
    place(dt);
    follow(dt);
    running = true;
  }

  // Abre ya en movimiento: dos segundos de ventaja, con el rastro escrito.
  terrain.invalidate(settings.relief);
  restart();
  for (let i = 0; i < 180; i++) {
    advance(1 / 60);
    place(1 / 60);
  }
  stage.orbit.target.copy(origin);

  return {
    update,
    draw() {
      if (running) hum();
      else hush();
      running = false;
    },
    readouts: () => {
      const [left, right, front, rear] = model.load;
      const total = left + right + front + rear;
      const [leftTint, rightTint] = sides.map(({ tint }) => tint.on);
      return [
        {
          id: 'status',
          label: 'Estado',
          value: 0,
          text: statusText(model.upright, total, leftTint === true, rightTint === true),
        },
        {
          id: 'ideal',
          label: 'Giro ideal',
          value: (settings.right - settings.left) / TRACK_WIDTH,
          unit: 'rad/s',
        },
        { id: 'real', label: 'Giro real', value: yawRate, unit: 'rad/s' },
        {
          id: 'weight',
          label: 'Peso',
          value: 0,
          text: sharesText(['izq', 'der', 'del', 'tras'], [left, right, front, rear]),
        },
        { id: 'apart', label: 'Separación', value: separation(), unit: 'm' },
      ];
    },
    onParam(id, value) {
      if (id === 'ground' || id === 'relief') {
        const ground = id === 'ground' ? groundOf(value) : settings.ground;
        const relief = id === 'relief' ? Number(value) : settings.relief;
        model.setTerrain(ground, relief);
        terrain.invalidate(relief);
      } else if (id === 'comForward') model.setCenter(Number(value), settings.comHeight);
      else if (id === 'comHeight') model.setCenter(settings.comForward, Number(value));
      else if (id === 'left' || id === 'right' || id === 'gravity' || id === 'mass') {
        settings[id] = Number(value);
      }
      place(0); // en pausa también se ve el cambio
    },
    onAction(id) {
      if (id === 'reset') restart();
    },
    attractors: () => attractors,
    onQuality({ trail: share }) {
      for (const item of [trail, idealTrail]) item.setVisibleSeconds(TRAIL * share);
    },
    stats: () => ({ separation: separation(), upright: model.upright }),
    dispose() {
      for (const { motor, squeal } of sides) {
        motor.stop();
        squeal.stop();
      }
      car.dispose();
      ghost.dispose();
      terrain.dispose();
      trail.dispose();
      idealTrail.dispose();
    },
  };
}
