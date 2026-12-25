/**
 * Guardar y cargar lo aprendido en JSON :D
 *
 * El archivo lleva la tarea, la semilla y los pesos, así que basta para repetir
 * la caminata. Los pesos son de 32 bits y JSON escribe los decimales necesarios
 * para recuperarlos exactos : )
 */
import { taskWeightCount, type Task } from './tasks.js';

export interface Brain {
  task: Task;
  /** Semilla del entrenamiento. */
  seed: number;
  /** Generaciones, o rondas en el lenguaje. */
  trained: number;
  /** Metros con descuentos al caminar, vueltas al manejar, acierto de 0 a 1 al hablar. */
  score: number;
  weights: Float32Array;
}

/**
 * Versión del formato. Sube también si cambia lo que significa una entrada o una
 * salida de la red: los pesos viejos cabrían, pero ya no querrían decir lo mismo :o
 */
export const BRAIN_VERSION = 1;
const FORMAT = 'placa-brain';

export function brainToJson(brain: Brain): string {
  const { task, seed, trained, score, weights } = brain;
  const text = JSON.stringify({
    format: FORMAT,
    version: BRAIN_VERSION,
    task,
    seed,
    trained,
    score,
    weights: Array.from(weights),
  });
  // Mejor quejarse al guardar que al cargar, cuando ya no hay remedio :C
  brainFromJson(text);
  return text;
}

/** Lee un cerebro. El archivo puede venir de cualquiera, así que se revisa todo. */
export function brainFromJson(text: string): Brain {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es JSON válido :C');
  }
  if (!isRecord(raw) || raw.format !== FORMAT) {
    throw new Error('El archivo no es un cerebro de Placa :C');
  }
  if (raw.version !== BRAIN_VERSION) {
    throw new Error(`Este cerebro es de otra versión; aquí se lee la versión ${BRAIN_VERSION} :C`);
  }
  const task = readTask(raw.task);
  const count = taskWeightCount(task);
  const { weights } = raw;
  if (
    !Array.isArray(weights) ||
    weights.length !== count ||
    !weights.every((w) => typeof w === 'number' && Number.isFinite(Math.fround(w)))
  ) {
    throw new Error(`Los pesos no encajan: se esperaban ${count} números :C`);
  }
  return {
    task,
    seed: integer(raw, 'seed', Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
    trained: integer(raw, 'trained', 0, Number.MAX_SAFE_INTEGER),
    score: number(raw, 'score', -Number.MAX_VALUE),
    weights: Float32Array.from(weights as number[]),
  };
}

type Fields = Record<string, unknown>;

const isRecord = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

function number(from: Fields, key: string, min = 0, max = Number.MAX_VALUE): number {
  const value = from[key];
  if (typeof value !== 'number' || !(value >= min && value <= max)) {
    throw new Error(`El campo "${key}" no es válido :C`);
  }
  return value;
}

function integer(from: Fields, key: string, min: number, max: number): number {
  const value = number(from, key, min, max);
  if (!Number.isInteger(value)) throw new Error(`El campo "${key}" debe ser entero :C`);
  return value;
}

function readTask(raw: unknown): Task {
  const task = isRecord(raw) ? raw : {};
  const world = isRecord(task.world) ? task.world : {};
  switch (task.kind) {
    case 'walk':
      return {
        kind: 'walk',
        // Con tope: un archivo ajeno no debe poder pedir un cuerpo gigante :o
        pairs: integer(task, 'pairs', 2, 12),
        world: { gravity: number(world, 'gravity'), friction: number(world, 'friction') },
      };
    case 'drive':
      return {
        kind: 'drive',
        trackSeed: integer(task, 'trackSeed', Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
        world: {
          gravity: number(world, 'gravity'),
          grip: number(world, 'grip'),
          topSpeed: number(world, 'topSpeed', 1e-3),
        },
      };
    case 'talk':
      return {
        kind: 'talk',
        meanings: integer(task, 'meanings', 1, 64),
        symbols: integer(task, 'symbols', 1, 64),
        noise: number(task, 'noise', 0, 1),
      };
    default:
      throw new Error('El campo "kind" de la tarea no se conoce :C');
  }
}
