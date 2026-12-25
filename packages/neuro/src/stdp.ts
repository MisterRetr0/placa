/**
 * Plasticidad según el momento del disparo (STDP) :D
 *
 * Con Δt = t_destino - t_origen, en segundos, cada par de disparos cambia el peso en
 *
 *   Δw/w_máx = +A₊·e^(-Δt/τ₊)   si Δt > 0   (el origen llegó antes: se fortalece)
 *   Δw/w_máx = -A₋·e^(+Δt/τ₋)   si Δt ≤ 0   (llegó tarde o a la vez: se debilita)
 *
 * Ecuación, constantes y topes de Song, Miller y Abbott (2000), "Competitive Hebbian learning
 * through spike-timing-dependent synaptic plasticity", Nature Neuroscience 3, 919-926,
 * https://doi.org/10.1038/78829. Allí Δt lleva el signo contrario.
 *
 * Con dos trazas por neurona se suman todos los pares sin guardar la historia. El decaimiento
 * es exacto, así que el único error es el redondeo de los pesos (Float32): menos de 1e-7 de
 * w_máx por par.
 *
 * Aproximaciones: Δt se mide en pasos enteros, los pares se suman sin influirse y los pesos se
 * recortan en 0 y w_máx. El artículo cambia conductancias; aquí, saltos de voltaje. Una sinapsis
 * real depende además de la frecuencia, del voltaje y de la química :C
 */
import type { LifNetwork } from './lif.js';

export interface StdpSettings {
  /** Cambio máximo por par, como fracción de w_máx (sin unidades, positivos). */
  aPlus: number;
  aMinus: number;
  /** Anchos de la ventana (s). */
  tauPlus: number;
  tauMinus: number;
}

/** Las constantes del artículo: debilitar pesa un 5 % más que fortalecer. */
export const STDP_DEFAULTS: StdpSettings = {
  aPlus: 0.005,
  aMinus: 0.005 * 1.05,
  tauPlus: 0.02,
  tauMinus: 0.02,
};

/** La curva teórica: Δw/w_máx para un par con `lag` = t_destino - t_origen (s). */
export function stdpWindow(lag: number, s: StdpSettings = STDP_DEFAULTS): number {
  return lag > 0 ? s.aPlus * Math.exp(-lag / s.tauPlus) : -s.aMinus * Math.exp(lag / s.tauMinus);
}

export class Stdp {
  /**
   * plastic[destino * n + origen]: 1 si esa conexión aprende. Al crearse se marcan los pesos
   * positivos, así una conexión que baja a 0 todavía puede volver : )
   */
  readonly plastic: Uint8Array;
  /** Rastro que deja cada neurona al disparar, visto como origen y como destino. */
  private readonly preTrace: Float64Array;
  private readonly postTrace: Float64Array;

  /**
   * Conecta la red antes de crear esto: las conexiones que aprenden se eligen aquí.
   *
   * @param maxWeight Peso máximo w_máx, en mV por disparo.
   */
  constructor(
    readonly network: LifNetwork,
    readonly maxWeight: number,
    readonly settings: StdpSettings = STDP_DEFAULTS,
  ) {
    if (!(maxWeight > 0)) throw new RangeError(`El peso máximo debe ser positivo: ${maxWeight}`);
    if (!(settings.tauPlus > 0 && settings.tauMinus > 0)) {
      throw new RangeError('Las constantes de tiempo de STDP deben ser positivas');
    }
    const n = network.count;
    this.preTrace = new Float64Array(n);
    this.postTrace = new Float64Array(n);
    this.plastic = Uint8Array.from(network.weights, (w, k) =>
      w > 0 && k % n !== Math.floor(k / n) ? 1 : 0,
    );
  }

  /** Aprende de lo que acaba de pasar. Llámalo después de cada `network.step(dt)`, con el mismo `dt`. */
  step(dt: number): void {
    const { preTrace, postTrace, plastic, maxWeight, settings: s } = this;
    const { weights, fired, firedCount, count: n } = this.network;
    const fadePre = Math.exp(-dt / s.tauPlus);
    const fadePost = Math.exp(-dt / s.tauMinus);
    for (let i = 0; i < n; i++) {
      preTrace[i] *= fadePre;
      postTrace[i] *= fadePost;
    }
    // El orden de estas vueltas es lo que hace que Δt = 0 debilite, como en el artículo :o
    for (let f = 0; f < firedCount; f++) {
      const to = fired[f];
      for (let from = 0, k = to * n; from < n; from++, k++) {
        if (plastic[k]) weights[k] = Math.min(maxWeight, weights[k] + maxWeight * preTrace[from]);
      }
    }
    for (let f = 0; f < firedCount; f++) postTrace[fired[f]] += s.aMinus;
    for (let f = 0; f < firedCount; f++) {
      const from = fired[f];
      for (let to = 0, k = from; to < n; to++, k += n) {
        if (plastic[k]) weights[k] = Math.max(0, weights[k] - maxWeight * postTrace[to]);
      }
      preTrace[from] += s.aPlus;
    }
  }
}
