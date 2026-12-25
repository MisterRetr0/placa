/**
 * Los estilos de los mandos : )
 *
 * La app cambia de placa redefiniendo `--placa-bg`, `--placa-ink` y
 * `--placa-dye`; sin ellas se usa la paleta Radiografía. El texto va siempre en
 * tinta sobre fondo, y el metal es metal en todas las placas. Una sola luz,
 * arriba a la izquierda: brillos hacia allá, sombras hacia abajo a la derecha.
 */
const STYLE_ID = 'placa-controls-styles';

const CSS = `
.placa-control {
  --_bg: var(--placa-bg, #10262b);
  --_ink: var(--placa-ink, #d9eee9);
  --_dye: var(--placa-dye, #ff7d8e);
  box-sizing: border-box;
  padding: 12px;
  border: 1px solid color-mix(in srgb, var(--_ink) 18%, var(--_bg));
  border-radius: 10px;
  background: var(--_bg);
  color: var(--_ink);
  font: 500 13px/1.3 system-ui, sans-serif;
  box-shadow: 3px 4px 12px rgb(0 0 0 / 0.28);
}
.placa-control *, .placa-control *::before, .placa-control *::after { box-sizing: border-box; }
.placa-label { letter-spacing: 0.02em; }
.placa-number { font-variant-numeric: tabular-nums; font-size: 15px; font-weight: 600; }

.placa-knob { display: inline-flex; flex-direction: column; align-items: center; gap: 8px; width: 136px; text-align: center; }
.placa-dial {
  position: relative;
  width: 76px;
  height: 76px;
  border-radius: 50%;
  cursor: grab;
  touch-action: none; /* girar la perilla no desplaza la página : ) */
  user-select: none;
  -webkit-user-select: none;
  background:
    radial-gradient(circle at 32% 28%, rgb(255 255 255 / 0.75), transparent 38%),
    repeating-radial-gradient(circle, rgb(0 0 0 / 0.07) 0 1px, transparent 1px 3px),
    linear-gradient(135deg, #eef3f4 0%, #a9b6ba 42%, #5d6b70 78%, #3d484c 100%);
  box-shadow:
    4px 6px 10px rgb(0 0 0 / 0.45),
    inset 1px 1px 1px rgb(255 255 255 / 0.8),
    inset -2px -2px 3px rgb(0 0 0 / 0.4);
}
.placa-dial:active { cursor: grabbing; }
.placa-rotor { position: absolute; inset: 0; border-radius: 50%; }
.placa-mark {
  position: absolute;
  top: 5px;
  left: calc(50% - 4px);
  width: 8px;
  height: 24px;
  border-radius: 4px;
  background: #0b1416;
  box-shadow: 1px 1px 0 rgb(255 255 255 / 0.55);
}
.placa-mark::after {
  content: '';
  position: absolute;
  inset: 2px;
  border-radius: 2px;
  background: var(--_dye);
}
.placa-range {
  width: 100%;
  height: 24px;
  margin: 0;
  accent-color: var(--_dye);
  cursor: pointer;
}
.placa-range:focus-visible { outline: 2px solid var(--_ink); outline-offset: 2px; border-radius: 4px; }
.placa-knob:focus-within .placa-dial {
  outline: 1px dashed color-mix(in srgb, var(--_ink) 60%, transparent);
  outline-offset: 4px;
}

.placa-switch { position: relative; display: inline-flex; align-items: center; gap: 10px; cursor: pointer; }
.placa-switch-input {
  position: absolute;
  left: 12px;
  width: 52px;
  height: 28px;
  margin: 0;
  opacity: 0;
  cursor: pointer;
  z-index: 1;
}
.placa-track {
  position: relative;
  flex: none;
  width: 52px;
  height: 28px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--_ink) 55%, var(--_bg));
  background: color-mix(in srgb, #000 35%, var(--_bg));
  box-shadow: inset 2px 3px 5px rgb(0 0 0 / 0.5);
}
.placa-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: linear-gradient(135deg, #f4f7f8, #95a3a8 55%, #4a565a);
  box-shadow: 2px 2px 4px rgb(0 0 0 / 0.55);
  transition: transform 0.12s ease-out;
}
.placa-switch-input:checked + .placa-track { background: var(--_dye); }
.placa-switch-input:checked + .placa-track .placa-thumb { transform: translateX(24px); }
.placa-switch-input:focus-visible + .placa-track { outline: 2px solid var(--_ink); outline-offset: 3px; }
/* La palabra cambia junto con la posición: el estado no depende del color : ) */
.placa-state { min-width: 5.6em; font-weight: 600; }
.placa-state::before { content: 'Apagado'; }
.placa-switch-input:checked ~ .placa-state::before { content: 'Encendido'; }

.placa-choice { display: inline-flex; flex-direction: column; gap: 6px; min-width: 160px; }
.placa-select {
  min-height: 36px;
  padding: 0 8px;
  border: 1px solid color-mix(in srgb, var(--_ink) 55%, var(--_bg));
  border-radius: 6px;
  background: var(--_bg);
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.placa-select:focus-visible { outline: 2px solid var(--_ink); outline-offset: 2px; }

.placa-readout { display: inline-flex; flex-direction: column; gap: 2px; min-width: 112px; }

@media (prefers-reduced-motion: reduce) { .placa-thumb { transition: none; } }
@media (forced-colors: active) {
  .placa-mark, .placa-thumb { background: CanvasText; }
  .placa-dial, .placa-track { border: 2px solid CanvasText; }
  .placa-switch-input:checked + .placa-track { background: Highlight; }
}
`;

/** Pone la hoja de estilos en el documento. Llamarla mil veces pone una sola : ) */
export function injectStyles(doc: Document = document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  // Al principio del head, para que la app pueda sobrescribir sin pelear :D
  doc.head.prepend(style);
}
