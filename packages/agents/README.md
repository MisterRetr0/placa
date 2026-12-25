# @placa/agents

Criaturas que aprenden a caminar, carros que aprenden a manejar y dos agentes que inventan un lenguaje. Solo depende de `@placa/core`: corre en Node, en una página o en un Web Worker.

```ts
import { WalkerSchool } from '@placa/agents';

// 2 pares de patas, 24 criaturas, mutación 0.35, semilla 7
const school = new WalkerSchool(2, 24, 0.35, { gravity: 9.81, friction: 0.9 }, 7);
school.train(25);
console.log(school.history); // mejor puntaje de cada generación, en metros
```

`WalkerSchool`, `DrivingSchool` y `SignalGame` entrenan en serie, en el hilo que los llama. Para no frenar la imagen, usa `Evolution`.

## Tareas

Una tarea son datos sin métodos. Sirve para entrenar, para guardar y para armar un entorno.

| Tarea           | Campos                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------- |
| `kind: 'walk'`  | `pairs` (pares de patas, 2 o más), `world.gravity` (m/s²), `world.friction` (sin unidades)                |
| `kind: 'drive'` | `trackSeed` (elige la pista), `world.gravity` (m/s²), `world.grip` (sin unidades), `world.topSpeed` (m/s) |
| `kind: 'talk'`  | `meanings` (ideas), `symbols` (sonidos), `noise` (probabilidad, de 0 a 1)                                 |

## Entrenar en Web Workers

`Evolution` guarda la población y el azar. `evaluateBatch` hace el trabajo pesado y no guarda nada, así que puede correr en cualquier hilo.

El worker, completo:

```ts
import { evaluateBatch, type EvaluationJob } from '@placa/agents';

self.onmessage = (event: MessageEvent<EvaluationJob>) => {
  const result = evaluateBatch(event.data);
  self.postMessage(result, { transfer: [result.fitness.buffer] });
};
```

La página:

```ts
import { Evolution } from '@placa/agents';

const task = {
  kind: 'drive',
  trackSeed: 3,
  world: { gravity: 9.81, grip: 0.9, topSpeed: 3 },
} as const;
const evolution = new Evolution(task, 40, 0.3, 11); // tarea, población, mutación, semilla

const send = () =>
  evolution.jobs(workers.length).forEach((job, i) => {
    workers[i].postMessage(job, [job.genomes.buffer]);
  });

for (const worker of workers) {
  worker.onmessage = (event) => {
    if (evolution.receive(event.data)) send(); // nació otra generación
  };
}
send();
```

- **Misma semilla, misma curva**, con cualquier número de workers y aunque contesten en desorden. Es la misma curva que da la versión en serie.
- **Cambiar de pista o de gravedad:** `evolution.changeTask({ ...task, trackSeed: 8 })` y luego `send()`. La población conserva lo aprendido. Las respuestas que venían en camino se descartan solas. No sirve para cambiar `pairs`: ese cuerpo necesita otra red.
- **Dibujar la generación:** `evolution.genomes` tiene los pesos de todos. `createWalker(task, weights, body)` y `createDriver(task, weights, track)` arman cada agente.

La igualdad es exacta dentro de un mismo motor de JavaScript. Entre navegadores, `Math.sin` y `Math.tanh` pueden diferir en el último bit, y eso basta para que dos caminatas se separen.

## Guardar y cargar cerebros

```ts
import { brainFromJson, brainToJson, createWalker } from '@placa/agents';

// `champion` existe desde que termina la primera generación
if (!evolution.champion) throw new Error('Todavía no hay a quién guardar');
const text = brainToJson(evolution.champion);

const brain = brainFromJson(text);
if (brain.task.kind === 'walk') {
  const walker = createWalker(brain.task, brain.weights);
  walker.step(brain.task.world); // camina idéntico al original
}
```

El archivo lleva `format`, `version`, `task`, `seed`, `trained` (generaciones o rondas), `score` y `weights`. Al cargar se revisa todo; si algo no encaja, `brainFromJson` lanza un error que dice qué campo falla.

Un cerebro es el resultado, no la partida entera: no guarda la población ni el punto en que iba el azar, así que no sirve para continuar un entrenamiento donde quedó.

Para el lenguaje, los pesos salen de `game.exportWeights()` y vuelven con `game.importWeights(weights)`.

## Enchufar otro algoritmo

Los tres mundos cumplen el contrato `Environment` de `@placa/core`:

```ts
interface Environment {
  readonly observationSize: number;
  readonly action: ActionSpace; // varios números en [-1, 1], o elegir una opción
  reset(seed: number): Float32Array; // primera observación
  step(action: ArrayLike<number>): {
    observation: Float32Array;
    reward: number;
    terminated: boolean; // acabó por lo que pasó: un choque
    truncated: boolean; // acabó por tiempo
  };
}
```

Un piloto escrito a mano, sin red ni entrenamiento:

```ts
import { DriveEnvironment, RAY_ANGLES } from '@placa/agents';
import { runEpisode } from '@placa/core';

const env = new DriveEnvironment({
  kind: 'drive',
  trackSeed: 3,
  world: { gravity: 9.81, grip: 0.9, topSpeed: 3 },
});

const { reward } = runEpisode(env, 3, (rays) => {
  let turn = 0;
  RAY_ANGLES.forEach((angle, i) => (turn += Math.sin(angle) * (rays[i] + 1)));
  return [0.2 - turn * 0.4, 0.2 + turn * 0.4]; // rueda izquierda y derecha
});
console.log(reward); // vueltas
```

`step` reutiliza el objeto y la observación para no gastar memoria. Si tu algoritmo guarda experiencias, copia con `observation.slice()`.

| Entorno            | Observación                                                                  | Acción                                     | Recompensa por paso                                                    | Fin                                               |
| ------------------ | ---------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------- |
| `WalkEnvironment`  | Ritmo (seno y coseno), altura, inclinación y contacto de cada pata           | Un número por músculo                      | Metros ganados, menos 0.3 por metro de desvío y 1 si arrastra la panza | 480 pasos (8 s)                                   |
| `DriveEnvironment` | Siete rayos y la velocidad, de -1 a 1                                        | Rueda izquierda y derecha                  | Vueltas ganadas                                                        | Salirse, retroceder, 1.5 s sin avanzar, o 40 s    |
| `TalkEnvironment`  | `meanings + symbols` casillas con un único 1: la idea vista o el sonido oído | Un sonido en `speak`, una idea en `listen` | 1 si aciertan, al final de `listen`                                    | Las rondas pedidas (50); cada ronda son dos pasos |

- **La semilla de `reset`:** al manejar elige la pista; en el lenguaje, las ideas y el ruido; al caminar no hay azar y no cambia nada.
- **La suma de recompensas** es el puntaje que usa la evolución (al caminar, menos el de la postura inicial). Los algoritmos se comparan con la misma vara.
- **Lenguaje:** `env.turn` dice a quién le toca y `env.action` cambia con el turno. La recompensa es de los dos.

## Qué está comprobado

Pruebas en `tests/agents.test.ts` y `tests/agents-training.test.ts`:

- Entrenar por lotes da exactamente la curva de entrenar en serie, también al cambiar de pista.
- Un cerebro guardado y cargado camina idéntico durante los 8 segundos.
- Un diccionario perfecto acierta lo que predice la teoría: `1 - ruido + ruido / sonidos`.

## Qué aproxima

- El cuerpo es una red de masas y resortes; el suelo es un resorte rígido con fricción de Coulomb suavizada cerca de velocidad cero.
- El carro es cinemático: no derrapa de lado. Si pide más giro del que permite el agarre, gira menos y se abre.
- La evolución no garantiza el mejor resultado: con otra semilla, la curva cambia.
