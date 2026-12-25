/** Entornos, cerebros guardados y evaluación por lotes : ) */
import { describe, expect, it } from 'vitest';
import {
  brainFromJson,
  brainToJson,
  createDriver,
  createWalker,
  DriveEnvironment,
  DrivingSchool,
  evaluateBatch,
  Evolution,
  Network,
  RAY_ANGLES,
  SignalGame,
  TalkEnvironment,
  taskShape,
  WalkEnvironment,
  WalkerSchool,
  type Brain,
  type DriveTask,
  type TalkTask,
  type WalkTask,
} from '@placa/agents';
import { createRng, runEpisode, type Environment } from '@placa/core';

const WALK: WalkTask = { kind: 'walk', pairs: 2, world: { gravity: 9.81, friction: 0.9 } };
const DRIVE: DriveTask = {
  kind: 'drive',
  trackSeed: 3,
  world: { gravity: 9.81, grip: 0.9, topSpeed: 3 },
};
const TALK: TalkTask = { kind: 'talk', meanings: 6, symbols: 6, noise: 0 };

/** Lo que haría un grupo de Web Workers: copiar, calcular y contestar en desorden. */
function trainInBatches(evolution: Evolution, generations: number, parts: number): void {
  for (let g = 0; g < generations; g++) {
    const results = evolution
      .jobs(parts)
      .map((job) => structuredClone(job, { transfer: [job.genomes.buffer] }))
      .reverse()
      .map((job) => structuredClone(evaluateBatch(job)));
    results.forEach((r, i) => {
      expect(evolution.receive(r)).toBe(i === results.length - 1);
    });
  }
}

function trainedWalker(): Brain {
  const evolution = new Evolution(WALK, 10, 0.35, 7);
  trainInBatches(evolution, 4, 2);
  if (!evolution.champion) throw new Error('Sin campeón :C');
  return evolution.champion;
}

describe('entrenar por lotes', () => {
  it.each([1, 3, 50])('caminar en %i lotes da la misma curva que en serie', (parts) => {
    const school = new WalkerSchool(WALK.pairs, 8, 0.35, WALK.world, 3);
    school.train(4);
    const evolution = new Evolution(WALK, 8, 0.35, 3);
    trainInBatches(evolution, 4, parts);
    expect(evolution.history).toEqual(school.history);
    expect(evolution.best).toBe(school.best);
  });

  it('manejar da la misma curva que en serie, también al cambiar de pista', () => {
    const school = new DrivingSchool(12, 0.3, DRIVE.world, DRIVE.trackSeed, 5);
    school.train(4);
    school.changeTrack(8);
    school.train(3);
    const evolution = new Evolution(DRIVE, 12, 0.3, 5);
    trainInBatches(evolution, 4, 4);
    evolution.changeTask({ ...DRIVE, trackSeed: 8 });
    trainInBatches(evolution, 3, 5);
    expect(evolution.history).toEqual(school.history);
    expect(evolution.champion?.task).toEqual({ ...DRIVE, trackSeed: 8 });
  });

  it('ignora respuestas atrasadas o repetidas', () => {
    const evolution = new Evolution(DRIVE, 4, 0.3, 5);
    const [old] = evolution.jobs(2).map(evaluateBatch);
    evolution.changeTask({ ...DRIVE, trackSeed: 8 });
    expect(evolution.receive(old)).toBe(false);
    const [a, b] = evolution.jobs(2).map(evaluateBatch);
    expect(evolution.receive(a)).toBe(false);
    expect(evolution.receive(a)).toBe(false);
    expect(evolution.generation).toBe(0);
    expect(evolution.receive(b)).toBe(true);
    expect(evolution.receive(b)).toBe(false);
    expect(evolution.generation).toBe(1);
  });

  it('rechaza respuestas que no encajan y tareas de otro cuerpo', () => {
    const evolution = new Evolution(WALK, 4, 0.3, 5);
    const { ticket } = evolution.jobs(1)[0];
    const bad = (first: number, fitness: number[]) => () =>
      evolution.receive({ ticket, first, fitness: Float64Array.from(fitness) });
    expect(bad(3, [1, 1])).toThrow();
    expect(bad(-1, [1])).toThrow();
    expect(bad(0, [NaN])).toThrow();
    expect(() => evolution.changeTask({ ...WALK, pairs: 3 })).toThrow();
    expect(() => evolution.changeTask(DRIVE)).toThrow();
    expect(() => new Evolution(WALK, 0, 0.3, 5)).toThrow();
  });
});

describe('cerebros guardados', () => {
  it('uno cargado camina idéntico, paso a paso', () => {
    const brain = trainedWalker();
    const loaded = brainFromJson(brainToJson(brain));
    expect(loaded).toEqual(brain);
    if (loaded.task.kind !== 'walk') throw new Error('No camina :C');
    const a = createWalker(WALK, brain.weights);
    const b = createWalker(loaded.task, loaded.weights);
    for (let i = 0; i < 1920; i++) {
      a.step(WALK.world);
      b.step(loaded.task.world);
      if (i % 60 === 0) expect(b.position).toEqual(a.position);
    }
    expect(b.position).toEqual(a.position);
    // El puntaje guardado se puede volver a obtener, no es un adorno :o
    expect(b.fitness()).toBe(brain.score);
  });

  it('uno cargado maneja idéntico', () => {
    const evolution = new Evolution(DRIVE, 12, 0.3, 5);
    trainInBatches(evolution, 4, 3);
    const brain = evolution.champion;
    if (!brain) throw new Error('Sin campeón :C');
    const loaded = brainFromJson(brainToJson(brain));
    if (loaded.task.kind !== 'drive') throw new Error('No maneja :C');
    const car = createDriver(loaded.task, loaded.weights);
    while (car.alive && car.time < 40) car.step(loaded.task.world);
    expect(car.laps).toBe(brain.score);
  });

  it('un lenguaje cargado conserva el vocabulario', () => {
    const game = new SignalGame(6, 6, createRng(4));
    for (let i = 0; i < 5000; i++) game.play(0.3, 0);
    const brain: Brain = {
      task: TALK,
      seed: 4,
      trained: game.rounds,
      score: game.accuracy,
      weights: game.exportWeights(),
    };
    const copy = new SignalGame(6, 6, createRng(99));
    copy.importWeights(brainFromJson(brainToJson(brain)).weights);
    for (let m = 0; m < 6; m++) {
      for (let s = 0; s < 6; s++) expect(copy.probability(m, s)).toBe(game.probability(m, s));
    }
    expect(copy.exportWeights()).toEqual(brain.weights);
    expect(() => copy.importWeights(new Float32Array(5))).toThrow();
  });

  it('rechaza archivos dañados con un motivo claro', () => {
    const brain: Brain = {
      task: WALK,
      seed: 1,
      trained: 0,
      score: 0,
      weights: new Evolution(WALK, 1, 0.3, 1).genomes[0],
    };
    const text = brainToJson(brain);
    const broken = (change: Record<string, unknown>) => () =>
      brainFromJson(JSON.stringify({ ...(JSON.parse(text) as object), ...change }));
    expect(broken({})).not.toThrow();
    expect(() => brainFromJson('{')).toThrow(/JSON/);
    expect(() => brainFromJson('null')).toThrow(/cerebro/);
    expect(broken({ format: 'otro' })).toThrow(/cerebro/);
    expect(broken({ version: 2 })).toThrow(/versión/);
    expect(broken({ seed: 1.5 })).toThrow(/seed/);
    expect(broken({ trained: -1 })).toThrow(/trained/);
    expect(broken({ score: null })).toThrow(/score/);
    expect(broken({ weights: [1, 2] })).toThrow(/pesos/);
    expect(broken({ weights: Array.from(brain.weights, () => 1e300) })).toThrow(/pesos/);
    expect(broken({ weights: Array.from(brain.weights, () => null) })).toThrow(/pesos/);
    expect(broken({ task: { ...WALK, kind: 'volar' } })).toThrow(/kind/);
    expect(broken({ task: { ...WALK, pairs: 1e9 } })).toThrow(/pairs/);
    expect(broken({ task: { ...WALK, world: { gravity: 9.81 } } })).toThrow(/friction/);
    expect(broken({ task: { ...DRIVE, world: { ...DRIVE.world, topSpeed: 0 } } })).toThrow(
      /topSpeed/,
    );
    // Guardar algo que no se podrá leer sería peor que avisar :C
    expect(() => brainToJson({ ...brain, weights: new Float32Array([NaN]) })).toThrow();
  });
});

describe('entornos reset / step / reward', () => {
  it('caminar: igual que la criatura, y las recompensas suman su puntaje', () => {
    const { weights } = trainedWalker();
    const walker = createWalker(WALK, weights);
    const start = walker.fitness();
    for (let i = 0; i < 1920; i++) walker.step(WALK.world);

    const env = new WalkEnvironment(WALK);
    const brain = new Network(taskShape(WALK), weights);
    const run = runEpisode(env, 0, (o) => brain.think(o));
    expect(run.steps).toBe(480);
    expect(env.walker.position).toEqual(walker.position);
    const error = Math.abs(run.reward - (walker.fitness() - start));
    console.info(`caminar: error de la suma de recompensas ${error.toExponential(1)} m`);
    expect(error).toBeLessThan(1e-10);
  });

  it('manejar: igual que el carro, y las recompensas suman las vueltas', () => {
    const evolution = new Evolution(DRIVE, 12, 0.3, 5);
    trainInBatches(evolution, 4, 1);
    const champion = evolution.champion;
    if (!champion) throw new Error('Sin campeón :C');
    const env = new DriveEnvironment(DRIVE);
    const brain = new Network(taskShape(DRIVE), champion.weights);
    const run = runEpisode(env, DRIVE.trackSeed, (o) => brain.think(o));
    const error = Math.abs(run.reward - champion.score);
    console.info(`manejar: error de la suma de recompensas ${error.toExponential(1)} vueltas`);
    expect(error).toBeLessThan(1e-10);
  });

  it('manejar: otro algoritmo, escrito a mano, da vueltas en varias pistas', () => {
    const env = new DriveEnvironment(DRIVE);
    const laps = [3, 8, 21].map(
      (track) =>
        runEpisode(env, track, (rays) => {
          // Girar hacia donde hay más espacio: sin red y sin entrenar : )
          let turn = 0;
          RAY_ANGLES.forEach((angle, i) => (turn += Math.sin(angle) * (rays[i] + 1)));
          // Avance a 1.8 m/s: 72 m en 40 s, más que el largo de cualquiera de estas pistas.
          return [0.2 - turn * 0.4, 0.2 + turn * 0.4];
        }).reward,
    );
    console.info(`a mano: ${laps.map((l) => l.toFixed(2)).join(', ')} vueltas`);
    for (const l of laps) expect(l).toBeGreaterThan(1);
  });

  it.each([0, 0.3])('lenguaje: un diccionario perfecto llega al techo con ruido %f', (noise) => {
    const task = { ...TALK, noise };
    const rounds = 20000;
    const env = new TalkEnvironment(task, rounds);
    const run = runEpisode(env, 1, (o) => {
      const seen = o.indexOf(1);
      return [env.turn === 'speak' ? seen : seen - task.meanings];
    });
    const ceiling = new SignalGame(6, 6, createRng(1)).ceiling(noise);
    const sigma = Math.sqrt((ceiling * (1 - ceiling)) / rounds);
    const error = Math.abs(run.reward / rounds - ceiling);
    console.info(`lenguaje, ruido ${noise}: error ${error.toExponential(1)}, sigma ${sigma}`);
    expect(run.steps).toBe(rounds * 2);
    expect(error).toBeLessThanOrEqual(4 * sigma);
  });

  it('lenguaje: responder siempre lo mismo acierta 1 de cada `meanings`', () => {
    const rounds = 20000;
    const run = runEpisode(new TalkEnvironment(TALK, rounds), 2, () => [0]);
    const sigma = Math.sqrt(((1 / 6) * (5 / 6)) / rounds);
    expect(Math.abs(run.reward / rounds - 1 / 6)).toBeLessThan(4 * sigma);
  });

  it.each<[string, Environment]>([
    ['caminar', new WalkEnvironment(WALK)],
    ['manejar', new DriveEnvironment(DRIVE)],
    ['lenguaje', new TalkEnvironment(TALK, 100)],
  ])('%s: misma semilla, mismo episodio, y reiniciar no deja rastro', (_, env) => {
    const trace = () => {
      const rng = createRng(9);
      const seen: number[] = [];
      let o = env.reset(6);
      for (let done = false; !done;) {
        expect(o.length).toBe(env.observationSize);
        seen.push(...o);
        const { action } = env;
        const s = env.step(
          action.kind === 'discrete'
            ? [Math.floor(rng() * action.options)]
            : Array.from({ length: action.size }, () => rng() * 2 - 1),
        );
        seen.push(s.reward);
        o = s.observation;
        done = s.terminated || s.truncated;
      }
      return seen;
    };
    const first = trace();
    expect(first.every(Number.isFinite)).toBe(true);
    expect(trace()).toEqual(first);
    expect(() => env.step([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toThrow(/reset/);
  });

  it('rechaza acciones que no encajan', () => {
    const drive = new DriveEnvironment(DRIVE);
    drive.reset(3);
    expect(() => drive.step([1])).toThrow(/acción/);
    expect(() => drive.step([NaN, 0])).toThrow(/acción/);
    const talk = new TalkEnvironment(TALK, 10);
    talk.reset(1);
    expect(() => talk.step([6])).toThrow(/acción/);
    expect(() => talk.step([0.5])).toThrow(/acción/);
  });
});
