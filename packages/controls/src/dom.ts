/** Ayudas pequeñas de DOM para los mandos : ) */
import { injectStyles } from './styles.js';

let serial = 0;

export function uniqueId(prefix: string): string {
  serial += 1;
  return `placa-${prefix}-${serial}`;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Raíz de un mando; de paso garantiza que los estilos estén puestos. */
export function root<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  kind: string,
): HTMLElementTagNameMap[K] {
  injectStyles();
  return el(tag, `placa-control placa-${kind}`);
}
