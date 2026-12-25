/**
 * Descubre los laboratorios: cada carpeta de `labs/` con un `index.ts` entra sola :D
 *
 * Los `index.ts` se cargan todos al abrir, así que deben ser ligeros; lo pesado se pide con
 * `import()` dentro de `create`.
 */
import { createCatalog } from './catalog.js';
import type { LabDefinition } from './lab.js';

export const catalog = createCatalog(
  Object.values(
    import.meta.glob<LabDefinition>('./labs/*/index.ts', { eager: true, import: 'default' }),
  ),
);
