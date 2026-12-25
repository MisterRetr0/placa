/**
 * Qué se aprende y en qué mundo : )
 *
 * Una tarea son solo datos: viaja a un Web Worker o a un archivo JSON tal cual.
 * Con la tarea y los pesos se rearma el agente completo.
 */
import { DriverCar, DRIVER_SHAPE, Track, type DriverWorld } from './driver.js';
import { Network, weightCount, type Shape } from './network.js';
import { brainShape, buildAnatomy, Walker, type Anatomy, type WalkerWorld } from './walker.js';

export interface WalkTask {
  kind: 'walk';
  /** Pares de patas, de 2 en adelante. */
  pairs: number;
  world: WalkerWorld;
}

export interface DriveTask {
  kind: 'drive';
  /** Semilla de la pista: otra semilla, otra pista. */
  trackSeed: number;
  world: DriverWorld;
}

export interface TalkTask {
  kind: 'talk';
  /** Cuántas ideas hay que nombrar. */
  meanings: number;
  /** Cuántos sonidos hay para nombrarlas. */
  symbols: number;
  /** Probabilidad, de 0 a 1, de que el sonido llegue cambiado por uno al azar. */
  noise: number;
}

/** Tareas que se resuelven con una red y evolución. */
export type NetworkTask = WalkTask | DriveTask;
export type Task = NetworkTask | TalkTask;

/** Forma de la red que controla el cuerpo de una tarea. */
export function taskShape(task: NetworkTask): Shape {
  return task.kind === 'walk' ? brainShape(buildAnatomy(task.pairs)) : DRIVER_SHAPE;
}

/** Cuántos números hacen falta para guardar lo aprendido. */
export function taskWeightCount(task: Task): number {
  // En el lenguaje son dos tablas: la de quien habla y la de quien escucha : )
  return task.kind === 'talk' ? 2 * task.meanings * task.symbols : weightCount(taskShape(task));
}

/** Criatura lista para caminar. Para una población, comparte `body`. */
export function createWalker(
  task: WalkTask,
  weights: Float32Array,
  body: Anatomy = buildAnatomy(task.pairs),
): Walker {
  return new Walker(body, new Network(brainShape(body), weights));
}

/** Carro en la salida. Para una población, comparte `track`. */
export function createDriver(
  task: DriveTask,
  weights: Float32Array,
  track: Track = new Track(task.trackSeed),
): DriverCar {
  return new DriverCar(new Network(DRIVER_SHAPE, weights), track);
}
