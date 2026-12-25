/**
 * Contrato para aprender por ensayo y error: `reset / step / reward` :D
 *
 * Separa el mundo del algoritmo. Quien implemente `Environment` se puede entrenar
 * con evolución, con gradientes o con reglas escritas a mano, sin cambiar nada.
 */

/** Qué se puede hacer: varios números en [-1, 1], o elegir una opción de 0 a `options - 1`. */
export type ActionSpace =
  | { readonly kind: 'continuous'; readonly size: number }
  | { readonly kind: 'discrete'; readonly options: number };

export interface EnvironmentStep {
  /** Lo que se percibe ahora. El arreglo se reutiliza: cópialo si lo quieres guardar :o */
  observation: Float32Array;
  /** Qué tan bien fue este paso. La suma del episodio es el puntaje. */
  reward: number;
  /** El episodio acabó por lo que pasó: un choque, una caída. */
  terminated: boolean;
  /** El episodio acabó por tiempo; el futuro todavía tenía valor : ) */
  truncated: boolean;
}

export interface Environment {
  readonly observationSize: number;
  /** Acciones válidas en el paso que sigue. Puede cambiar en juegos por turnos. */
  readonly action: ActionSpace;
  /** Empieza un episodio. Toda su suerte sale de `seed`: misma semilla, mismo episodio. */
  reset(seed: number): Float32Array;
  /** Aplica una acción. El objeto devuelto también se reutiliza. */
  step(action: ArrayLike<number>): EnvironmentStep;
}

export type Policy = (observation: Float32Array) => ArrayLike<number>;

/** Juega un episodio completo y devuelve la recompensa total y el número de pasos. */
export function runEpisode(
  env: Environment,
  seed: number,
  policy: Policy,
): { reward: number; steps: number } {
  let observation = env.reset(seed);
  let reward = 0;
  let steps = 0;
  for (;;) {
    const result = env.step(policy(observation));
    reward += result.reward;
    steps++;
    if (result.terminated || result.truncated) return { reward, steps };
    observation = result.observation;
  }
}
