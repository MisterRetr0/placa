import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Las pruebas leen el código fuente, sin compilar antes : )
const source = (name: string) =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export const sourceAliases = Object.fromEntries(
  ['core', 'physics', 'agents', 'neuro', 'render', 'sound', 'controls'].map((n) => [
    `@placa/${n}`,
    source(n),
  ]),
);

export default defineConfig({
  resolve: { alias: sourceAliases },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000, silent: false },
});
