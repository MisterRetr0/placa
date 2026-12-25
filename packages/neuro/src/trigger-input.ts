/**
 * Oídos para una red: convierte disparadores en golpes de voltaje :D
 *
 *   ΔV = ganancia · fuerza   (mV)
 *
 * Es una carga que entra de golpe, como la de una sinapsis de la propia red. Un golpe mayor que
 * el hueco hasta el umbral (15 mV con los valores por defecto) dispara solo; dos menores disparan
 * si caen lo bastante juntos.
 *
 * Metáfora: que un péndulo "toque" una neurona es un juego de conexiones, no un modelo de cómo
 * el cuerpo percibe.
 *
 * Aproximación: el golpe entra en el siguiente paso de la red, sin mirar `time`. El retraso es
 * lo que tarde quien une las piezas en volver a llamar a `step` :C
 */
import type { Trigger, TriggerSink } from '@placa/core';
import type { LifNetwork } from './lif.js';

export class TriggerInput implements TriggerSink {
  private readonly targets = new Map<string, readonly number[]>();

  /** @param gain Salto de voltaje que da un disparador de fuerza 1, en mV. */
  constructor(
    readonly network: LifNetwork,
    public gain = 20,
  ) {}

  /** Elige a qué neuronas llega una fuente. Con una lista vacía, la fuente se ignora. */
  connect(source: string, neurons: readonly number[]): void {
    for (const i of neurons) {
      if (!Number.isInteger(i) || i < 0 || i >= this.network.count) {
        throw new RangeError(`No existe la neurona ${i}`);
      }
    }
    this.targets.set(source, [...neurons]);
  }

  receive(trigger: Trigger): void {
    const strength = Math.min(1, Math.max(0, trigger.strength));
    if (!(strength > 0)) return; // también descarta NaN
    const jump = this.gain * strength;
    const chosen = this.targets.get(trigger.source);
    if (chosen) for (const i of chosen) this.network.inject(i, jump);
    else this.network.inject(hash(trigger.source) % this.network.count, jump);
  }
}

/** FNV-1a: el mismo nombre cae siempre en la misma neurona, sin configurar nada : ) */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
