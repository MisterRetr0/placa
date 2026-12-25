/**
 * El catálogo: revisa y ordena las definiciones : )
 *
 * Es una función pura, así que se prueba en Node. Quién las descubre está en `labs.ts`.
 * Una definición mal hecha detiene la suite al abrir, no a media demostración.
 */
import type { LabDefinition, Param } from './lab.js';

export interface Catalog {
  /** En el orden del selector. */
  readonly labs: readonly LabDefinition[];
  /** El laboratorio con ese `id`; si no existe, el primero. */
  resolve(id: string): LabDefinition;
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function fail(where: string, problem: string): never {
  throw new Error(`Laboratorio ${where}: ${problem}`);
}

function unique(where: string, what: string, items: readonly { readonly id: string }[]): void {
  const seen = new Set<string>();
  for (const { id } of items) {
    if (seen.has(id)) fail(where, `${what} repetido: «${id}»`);
    seen.add(id);
  }
}

function checkParam(where: string, param: Param): void {
  const name = `«${param.id}»`;
  if (param.kind === 'knob') {
    const { min, max, step, value } = param;
    if (!(min < max && step > 0)) fail(where, `el rango de ${name} no es válido`);
    if (!(value >= min && value <= max)) fail(where, `${name} empieza fuera de rango`);
  } else if (param.kind === 'choice') {
    unique(where, `opción de ${name}`, param.options);
    if (!param.options.some((option) => option.id === param.value)) {
      fail(where, `${name} empieza en una opción que no existe`);
    }
  }
}

export function createCatalog(definitions: readonly LabDefinition[]): Catalog {
  if (definitions.length === 0) throw new Error('No hay ningún laboratorio');
  for (const { id, params, actions = [], camera } of definitions) {
    if (!SLUG.test(id)) fail(`«${id}»`, 'el id solo admite minúsculas, números y guiones');
    unique(id, 'parámetro', params);
    unique(id, 'botón', actions);
    for (const param of params) checkParam(id, param);
    if (!(camera.distance > 0)) fail(id, 'la cámara necesita una distancia positiva');
  }
  unique('en el catálogo', 'id', definitions);
  const labs = [...definitions].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'es'),
  );
  return { labs, resolve: (id) => labs.find((lab) => lab.id === id) ?? labs[0] };
}
