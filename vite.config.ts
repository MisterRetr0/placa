import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { sourceAliases } from './vitest.config.ts';

// La suite y los ejemplos leen el código fuente: se edita y se ve al momento :D
export default defineConfig({
  base: './',
  // Three.js solo ya pasa de 500 kB; no es un descuido : )
  build: { chunkSizeWarningLimit: 800 },
  resolve: { alias: sourceAliases },
  server: { fs: { allow: [fileURLToPath(new URL('.', import.meta.url))] } },
});
