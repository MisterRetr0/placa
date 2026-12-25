/**
 * Compara la arena de Cimática en WebGPU con la de referencia en CPU, en el navegador : )
 *
 *   node scripts/compare-cimatica.mjs [--count=200000]
 *
 * Las dos parten de los mismos granos, pero después el azar es distinto: no se puede comparar
 * grano por grano. Se compara cómo se reparten, con dos cifras:
 *
 * - D, la distancia de Kolmogórov-Smirnov entre las dos distribuciones de |amplitud| bajo los
 *   granos. Dos muestras de N granos del mismo reparto pasan de 1.95·√(2/N) una vez en mil.
 * - La diferencia en el orden de la arena, que no debe pasar de 4 errores típicos.
 *
 * Con 0 pasos el azar todavía no entra y todo debe coincidir. La columna «control» es la CPU
 * contra sí misma con otra semilla: lo que difieren dos corridas correctas.
 */
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const count = Number(process.argv.find((a) => a.startsWith('--count='))?.split('=')[1] ?? 200_000);
const STEPS = [0, 12, 60, 240, 960];
const base = { frequency: 900, force: 40, thickness: 1, driverX: 0, driverY: 0 };
const CASES = {
  'al abrir': base,
  'agudo y en la esquina': { ...base, frequency: 2000, thickness: 0.7, driverX: -12, driverY: 12 },
  'grave y gruesa': { ...base, frequency: 350, thickness: 2, driverX: 5, driverY: -3.5 },
  'fuerza máxima': { ...base, frequency: 1600, force: 50 },
  'apenas despega': { ...base, force: 3 },
};
const BROWSERS = [
  ['Chrome', { channel: 'chrome' }, '--force_high_performance_gpu'],
  ['Edge', { channel: 'msedge' }, '--force_low_power_gpu'],
  ['Chromium', {}, '--force_high_performance_gpu'],
];

/** Mayor distancia entre las dos distribuciones acumuladas. */
function distance(a, b) {
  let sumA = 0;
  let sumB = 0;
  let worst = 0;
  a.forEach((_, k) => {
    sumA += a[k] / count;
    sumB += b[k] / count;
    worst = Math.max(worst, Math.abs(sumA - sumB));
  });
  return worst;
}

/** Error típico de la diferencia entre dos medias de |amplitud|. */
function spread(histogram) {
  const at = (k) => (k + 0.5) / histogram.length;
  const mean = histogram.reduce((sum, n, k) => sum + n * at(k), 0) / count;
  const variance = histogram.reduce((sum, n, k) => sum + n * (at(k) - mean) ** 2, 0) / count;
  return Math.sqrt((2 * variance) / count);
}

const server = await createServer({
  root: `${root}apps/suite`,
  configFile: `${root}vite.config.ts`,
  server: { port: 4329 },
  logLevel: 'warn',
});
await server.listen();
const url = server.resolvedUrls.local[0];
const limit = 1.95 * Math.sqrt(2 / count);
const seen = new Set();
let failed = 0;

try {
  for (const [name, options, gpuFlag] of BROWSERS) {
    let browser;
    try {
      browser = await chromium.launch({
        ...options,
        args: ['--enable-gpu', '--ignore-gpu-blocklist', gpuFlag],
      });
    } catch {
      continue; // ese navegador no está en este equipo : )
    }
    try {
      const page = await browser.newPage();
      // Una página sin escena: solo hace falta el origen para pedir los módulos.
      await page.goto(`${url}src/labs/cimatica/rules.ts`);
      const adapter = await page.evaluate(async () => {
        const found = await window.navigator.gpu?.requestAdapter();
        return found && `${found.info.vendor} ${found.info.architecture}`;
      });
      if (!adapter || seen.has(adapter)) continue;
      seen.add(adapter);
      console.log(`\n${name}: ${adapter}, ${count} granos, D permitida ${limit.toFixed(4)}`);
      const rows = [];
      for (const [label, settings] of Object.entries(CASES)) {
        const { gpu, cpu, control, whole } = await page.evaluate(
          async ([path, ...plan]) => {
            const { compare } = await import(path);
            return compare(...plan);
          },
          ['/src/labs/cimatica/compare.ts', settings, count, STEPS],
        );
        STEPS.forEach((steps, k) => {
          const d = distance(gpu[k].histogram, cpu[k].histogram);
          const gap = Math.abs(gpu[k].order - cpu[k].order);
          const allowed = (4 * spread(cpu[k].histogram)) / whole;
          const good = steps === 0 ? d < 1e-4 && gap < 1e-4 : d < limit && gap < allowed;
          if (!good) failed += 1;
          rows.push({
            caso: label,
            pasos: steps,
            'orden CPU': cpu[k].order.toFixed(4),
            'orden GPU': gpu[k].order.toFixed(4),
            permitida: allowed.toFixed(4),
            D: d.toFixed(5),
            'D control': distance(control[k].histogram, cpu[k].histogram).toFixed(5),
            bien: good ? 'sí' : 'NO',
          });
        });
      }
      console.table(rows);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}

if (seen.size === 0) console.log('Ningún navegador de este equipo tiene WebGPU :C');
else console.log(failed ? `${failed} comparaciones fuera de tolerancia` : 'WebGPU y CPU coinciden');
if (failed || seen.size === 0) process.exitCode = 1;
