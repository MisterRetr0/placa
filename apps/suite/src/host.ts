/**
 * El anfitrión: monta un laboratorio, dibuja sus mandos y lo desmonta sin dejar rastro : )
 */
import {
  createChoice,
  createKnob,
  createReadout,
  createSwitch,
  type Readout,
} from '@placa/controls';
import { createRng } from '@placa/core';
import { QUALITY, type QualityLevel, type Stage } from '@placa/render';
import type { SoundEngine } from '@placa/sound';
import type { LabContext, LabDefinition, LabInstance, Param, ParamValue } from './lab.js';

export interface HostOptions {
  stage: Stage;
  sound: SoundEngine;
  flash: () => boolean;
  /** El nivel de calidad de ahora. */
  level: () => QualityLevel;
  /** Las perillas del laboratorio van antes de este mando del núcleo. */
  knobsBefore: HTMLElement;
  /** Interruptores, elecciones y botones. */
  extras: HTMLElement;
  readouts: HTMLElement;
  /** Avisa si está cargando o si falló; vacío cuando está listo. */
  message: (text: string) => void;
}

interface Mounted {
  instance: LabInstance | undefined;
  readonly abort: AbortController;
  readonly controls: { dispose(): void }[];
  readonly gauges: Map<string, Readout>;
  /** Las palabras de las medidas que no son números. */
  readonly words: Map<string, string>;
}

export class LabHost {
  private mounted: Mounted | undefined;
  /** Lo que cada quien movió, para encontrarlo igual al volver. */
  private readonly memory = new Map<string, Record<string, ParamValue>>();

  constructor(private readonly options: HostOptions) {}

  /** La instancia lista, si ya cargó. */
  get instance(): LabInstance | undefined {
    return this.mounted?.instance;
  }

  async load(lab: LabDefinition): Promise<void> {
    this.unload();
    const { stage, sound, flash, level, message } = this.options;
    const mounted: Mounted = {
      instance: undefined,
      abort: new AbortController(),
      controls: [],
      gauges: new Map(),
      words: new Map(),
    };
    this.mounted = mounted;

    const values =
      this.memory.get(lab.id) ?? Object.fromEntries(lab.params.map((p) => [p.id, p.value]));
    this.memory.set(lab.id, values);
    const change = (id: string, value: ParamValue): void => {
      values[id] = value;
      mounted.instance?.onParam?.(id, value);
      this.measure();
    };
    for (const param of lab.params) this.addParam(mounted, param, values[param.id], change);
    const buttons = (lab.actions ?? []).map(({ id, label }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.disabled = true;
      button.addEventListener('click', () => {
        mounted.instance?.onAction?.(id);
        this.measure();
      });
      this.options.extras.append(button);
      mounted.controls.push({ dispose: () => button.remove() });
      return button;
    });

    stage.orbit.setPose(lab.camera);
    message('Cargando…');
    const given = { ...values };
    const context: LabContext = {
      stage,
      sound,
      flash,
      rng: createRng(7),
      values: given,
      signal: mounted.abort.signal,
    };
    let instance: LabInstance;
    try {
      instance = await lab.create(context);
    } catch (error) {
      if (mounted.abort.signal.aborted) return;
      console.error(error);
      message('Este laboratorio no pudo abrir. Elige otro o recarga la página.');
      return;
    }
    // Llegó tarde: ya se está viendo otro : )
    if (mounted.abort.signal.aborted) {
      instance.dispose();
      return;
    }
    mounted.instance = instance;
    instance.onQuality?.(QUALITY[level()], level());
    // Lo que se movió mientras cargaba no se pierde.
    for (const [id, value] of Object.entries(values)) {
      if (value !== given[id]) instance.onParam?.(id, value);
    }
    for (const button of buttons) button.disabled = false;
    message('');
    this.measure();
  }

  /** Pone al día las medidas en vivo. */
  measure(): void {
    const { mounted } = this;
    if (!mounted?.instance) return;
    for (const { id, label, value, unit, digits, text } of mounted.instance.readouts()) {
      if (text !== undefined) mounted.words.set(id, text);
      let readout = mounted.gauges.get(id);
      if (!readout) {
        readout = createReadout({
          label,
          ...(unit === undefined ? {} : { unit }),
          ...(text === undefined && digits === undefined
            ? {}
            : { format: (v: number) => mounted.words.get(id) ?? v.toFixed(digits) }),
        });
        mounted.gauges.set(id, readout);
        mounted.controls.push(readout);
        this.options.readouts.append(readout.element);
      }
      readout.set(value);
    }
  }

  private unload(): void {
    const { mounted } = this;
    if (!mounted) return;
    this.mounted = undefined;
    mounted.abort.abort();
    this.options.stage.setAttractors([]);
    mounted.instance?.dispose();
    for (const control of mounted.controls) control.dispose();
  }

  private addParam(
    mounted: Mounted,
    param: Param,
    value: ParamValue,
    change: (id: string, value: ParamValue) => void,
  ): void {
    const { id, label } = param;
    const onChange = (next: ParamValue): void => change(id, next);
    if (param.kind === 'knob') {
      const { min, max, step, unit, detents } = param;
      const knob = createKnob({
        label,
        min,
        max,
        step,
        value: Number(value),
        ...(unit === undefined ? {} : { unit }),
        ...(detents === undefined ? {} : { detents }),
        onChange,
      });
      this.options.knobsBefore.before(knob.element);
      mounted.controls.push(knob);
      return;
    }
    const control =
      param.kind === 'switch'
        ? createSwitch({ label, value: Boolean(value), onChange })
        : createChoice({ label, options: param.options, value: String(value), onChange });
    this.options.extras.append(control.element);
    mounted.controls.push(control);
  }
}
