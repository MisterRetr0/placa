/**
 * El puente entre laboratorios :D
 *
 * Algo continuo cruza un umbral y se vuelve un evento. Quien lo emite no sabe quién escucha,
 * y quien escucha no sabe si fue un péndulo, una rueda o un grano.
 */
export interface Trigger {
  /** Quién cruzó: `péndulo 7`, `rueda izquierda`... Siempre el mismo nombre para la misma cosa. */
  source: string;
  /** Segundos en el reloj de quien emite. */
  time: number;
  /** Qué tan fuerte fue, de 0 a 1. Cada laboratorio decide qué rapidez cuenta como 1. */
  strength: number;
}

/** Algo que recibe disparadores: una red, un sonido, una luz. */
export interface TriggerSink {
  /** El objeto se puede reutilizar entre llamadas: copia lo que necesites, no lo guardes :o */
  receive(trigger: Trigger): void;
}
