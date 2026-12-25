/**
 * Compara el Atlas del caos en WebGPU (32 bits) con el de referencia en CPU (64 bits) : )
 *
 *   node scripts/compare-atlas.mjs [--side=128]
 *
 * En el caos, dos cálculos correctos se separan. Por eso cada momento se juzga distinto, y al
 * lado va siempre el «control»: la CPU contra sí misma, guardando cada paso con 32 bits. Es lo
 * menos que puede errar una versión con esa precisión.
 *
 * - Hasta 1 s, péndulo a péndulo: la mediana y el 1 % peor no pasan de `SLACK` veces el
 *   control: una por cada evaluación de Runge-Kutta, que la gráfica también redondea.
 * - Siempre, la energía: su deriva media no pasa de la de la CPU por más de `ROUNDING`.
 * - Desde 10 s, el reparto: D es la distancia de Kolmogórov-Smirnov entre las luces de los
 *   dos mapas. Dos muestras de N pasan de 1.95·√(2/N) una vez en mil.
 */
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const side = Number(process.argv.find((a) => a.startsWith('--side='))?.split('=')[1] ?? 128);
const DT = 1 / 240;
const STEPS = [0, 60, 240, 480, 2400, 4800];
const SLACK = 4;
/** J/kg. En el mapa la energía va de 0 a 29: esto es menos del 0.004 %. */
const ROUNDING = 1e-3;
const TAU = 2 * Math.PI;
const CASES = {
  'mapa entero': { a: 0, b: 0, span: TAU },
  'caos, 16×': { a: 1.95, b: -1.12, span: TAU / 16 },
  'orden, 16×': { a: 0.3, b: 0.4, span: TAU / 16 },
  'caos, 256×': { a: 1.95, b: -1.12, span: TAU / 256 },
};
const BROWSERS = [
  ['Chrome', { channel: 'chrome' }, '--force_high_performance_gpu'],
  ['Edge', { channel: 'msedge' }, '--force_low_power_gpu'],
  ['Chromium', {}, '--force_high_performance_gpu'],
];

const server = await createServer({
  root: `${root}apps/suite`,
  configFile: `${root}vite.config.ts`,
  server: { port: 4349 },
  logLevel: 'warn',
});
await server.listen();
const url = server.resolvedUrls.local[0];
const limit = 1.95 * Math.sqrt(2 / side ** 2);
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
      await page.goto(`${url}src/labs/atlas/rules.ts`);
      const adapter = await page.evaluate(async () => {
        const found = await window.navigator.gpu?.requestAdapter();
        return found && `${found.info.vendor} ${found.info.architecture}`;
      });
      if (!adapter || seen.has(adapter)) continue;
      seen.add(adapter);
      console.log(`\n${name}: ${adapter}, ${side}×${side}, D permitida ${limit.toFixed(4)}`);
      const rows = [];
      for (const [label, view] of Object.entries(CASES)) {
        const found = await page.evaluate(
          async ([path, ...plan]) => {
            const { compare } = await import(path);
            return compare(...plan);
          },
          ['/src/labs/atlas/compare.ts', view, side, DT, STEPS],
        );
        for (const { steps, gpu, control, gpuDrift, cpuDrift } of found) {
          const time = steps * DT;
          // Con 0 pasos el control es exactamente el redondeo: no hace falta holgura de más.
          const near =
            time > 1 ||
            (gpu.median <= SLACK * control.median + 1e-7 && gpu.p99 <= SLACK * control.p99 + 1e-7);
          const steady = gpuDrift.mean <= cpuDrift.mean + ROUNDING;
          const alike = time < 10 || gpu.distance < limit;
          const good = near && steady && alike;
          if (!good) failed += 1;
          rows.push({
            caso: label,
            s: time,
            mediana: gpu.median.toExponential(1),
            '(control)': control.median.toExponential(1),
            p99: gpu.p99.toExponential(1),
            '(control) ': control.p99.toExponential(1),
            'juntos %': +(gpu.together * 100).toFixed(1),
            '(control)  ': +(control.together * 100).toFixed(1),
            D: gpu.distance.toFixed(4),
            'energía GPU': gpuDrift.mean.toExponential(1),
            'energía CPU': cpuDrift.mean.toExponential(1),
            bien: good ? 'sí' : 'NO',
          });
        }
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
