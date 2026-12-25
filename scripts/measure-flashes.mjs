/**
 * Cuenta destellos de verdad: mira lo que sale en pantalla, no lo que el código promete : )
 *
 *   node scripts/measure-flashes.mjs --lab=atlas [--set=Aumento:64] [--set=Tiempo:2]
 *        [--click="Soltar todos"] [--backend=cpu] [--quality=medium] [--seconds=12]
 *        [--plate=Plata]
 *
 * Recorre las cinco placas, derechas e invertidas. En cada una pone los mandos de `--set`,
 * pulsa el botón de `--click` y mira `--seconds` segundos.
 *
 * El criterio es el de WCAG 2.3.1. Un destello es un par de cambios opuestos de luminancia
 * relativa de 0.1 o más, con el lado oscuro por debajo de 0.8. No puede haber más de tres en un
 * segundo sobre una cuarta parte de un campo de 10°, que son 341×256 px, destellando a la vez.
 * Aquí la escena se parte en celdas de 8 px, cada una con su cuenta, y se busca el recuadro de
 * 341×256 con más celdas pasadas de tres. Salen dos cifras:
 *
 * - «a la vez», la que decide: solo las que cambiaron en el último 1/6 s. Lo que destella a más
 *   de 3 Hz da una vuelta al menos así de seguido.
 * - «en un segundo», más exigente que la norma: todas, aunque no coincidan. Un cuerpo pequeño
 *   que recorre el recuadro la sube sin que nunca destelle un área grande.
 *
 * Límites: el promedio de cada celda se hace en sRGB y la pantalla se mira al ritmo que dibuje
 * el equipo. No comprueba el destello rojo, y el tinte sí puede ser rojo :C
 */
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const all = (name) =>
  args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));
const one = (name, fallback = '') => all(name)[0] ?? fallback;
const lab = one('lab');
const settings = all('set').map((pair) => pair.split(':'));
const click = one('click');
const only = one('plate');
const seconds = Number(one('seconds', '12'));
const backend = one('backend');
const query = `?quality=${one('quality', 'medium')}${backend && `&backend=${backend}`}`;

/** Corre en la página: mira cada cuadro ya dibujado y lleva la cuenta de cada celda. */
async function watch(duration) {
  const CELL = 8;
  const RISE = 0.1;
  const DARK = 0.8;
  const view = document.querySelector('canvas');
  const wide = Math.floor(view.clientWidth / CELL);
  const high = Math.floor(view.clientHeight / CELL);
  // Mitad por mitad: así cada celda es el promedio de sus puntos y no uno al azar.
  const steps = [];
  for (let k = 1; wide * k < view.width; k *= 2) {
    const step = document.createElement('canvas');
    step.width = wide * k;
    step.height = high * k;
    steps.unshift(step.getContext('2d', { willReadFrequently: k === 1 }));
  }
  const linear = Float32Array.from({ length: 256 }, (_, i) =>
    i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4,
  );
  const cells = wide * high;
  const low = new Float32Array(cells).fill(1);
  const top = new Float32Array(cells);
  const heading = new Int8Array(cells);
  const turns = Array.from({ length: cells }, () => []);
  const field = [Math.min(wide, Math.round(341 / CELL)), Math.min(high, Math.round(256 / CELL))];
  const result = { worst: 0, now: 0, second: 0, frames: 0 };

  /** La mayor parte de un recuadro de 341×256 con celdas pasadas de tres. */
  function area(hot) {
    const sum = new Uint32Array((wide + 1) * (high + 1));
    for (let y = 0; y < high; y++) {
      for (let x = 0; x < wide; x++) {
        const at = (y + 1) * (wide + 1) + x + 1;
        sum[at] = hot[y * wide + x] + sum[at - 1] + sum[at - wide - 1] - sum[at - wide - 2];
      }
    }
    let most = 0;
    for (let y = field[1]; y <= high; y++) {
      for (let x = field[0]; x <= wide; x++) {
        const a = y * (wide + 1) + x;
        const b = a - field[1] * (wide + 1);
        most = Math.max(most, sum[a] - sum[a - field[0]] - sum[b] + sum[b - field[0]]);
      }
    }
    return most / (field[0] * field[1]);
  }

  await new Promise((resolve) => {
    const start = performance.now();
    const look = () => {
      const now = performance.now();
      let source = view;
      for (const step of steps) {
        step.drawImage(source, 0, 0, step.canvas.width, step.canvas.height);
        source = step.canvas;
      }
      const { data } = steps.at(-1).getImageData(0, 0, wide, high);
      const hot = new Uint8Array(cells);
      const live = new Uint8Array(cells);
      let any = false;
      for (let i = 0; i < cells; i++) {
        const light =
          0.2126 * linear[data[i * 4]] +
          0.7152 * linear[data[i * 4 + 1]] +
          0.0722 * linear[data[i * 4 + 2]];
        const list = turns[i];
        // Cada vuelta de 0.1 o más, desde el último extremo, es medio destello.
        if (heading[i] <= 0) low[i] = Math.min(low[i], light);
        if (heading[i] >= 0) top[i] = Math.max(top[i], light);
        if (heading[i] <= 0 && light - low[i] >= RISE && low[i] < DARK) {
          heading[i] = 1;
          top[i] = light;
          list.push(now);
        } else if (heading[i] >= 0 && top[i] - light >= RISE && light < DARK) {
          heading[i] = -1;
          low[i] = light;
          list.push(now);
        }
        while (list.length > 0 && now - list[0] > 1000) list.shift();
        const flashes = Math.floor(list.length / 2);
        result.worst = Math.max(result.worst, flashes);
        if (flashes <= 3) continue;
        any = hot[i] = 1;
        live[i] = Number(now - list.at(-1) <= 1000 / 6);
      }
      if (any) {
        result.second = Math.max(result.second, area(hot));
        result.now = Math.max(result.now, area(live));
      }
      result.frames += 1;
      if (now - start < duration) requestAnimationFrame(look);
      else resolve();
    };
    requestAnimationFrame(look);
  });
  return result;
}

const config = { root: `${root}apps/suite`, configFile: `${root}vite.config.ts` };
await build({ ...config, logLevel: 'warn' });
const server = await preview({ ...config, preview: { port: 4339, strictPort: false } });
let failed = 0;
try {
  const browser = await chromium.launch({
    channel: one('channel', 'chrome'),
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (error) => console.log(error.message));
    await page.goto(`${server.resolvedUrls.local[0]}${query}${lab && `#${lab}`}`);
    await page.waitForFunction(() => window.placa?.().ready);
    for (const [label, value] of settings) {
      const input = page.getByLabel(label, { exact: true }).first();
      if ((await input.evaluate((e) => e.tagName)) === 'SELECT') await input.selectOption(value);
      else await input.fill(value);
    }
    await page.waitForTimeout(2000);
    const rows = [];
    for (const inverted of [false, true]) {
      if (inverted) await page.getByLabel('Invertir').click();
      for (const plate of await page.locator('#plates label').all()) {
        if (only && (await plate.innerText()) !== only) continue;
        await plate.click();
        await page.waitForTimeout(300);
        if (click) await page.getByRole('button', { name: click }).click();
        const { worst, now, second, frames } = await page.evaluate(watch, seconds * 1000);
        const good = now < 0.25;
        if (!good) failed += 1;
        rows.push({
          placa: `${await plate.innerText()}${inverted ? ', invertida' : ''}`,
          'peor celda (destellos/s)': worst,
          'a la vez (%)': +(now * 100).toFixed(1),
          'en un segundo (%)': +(second * 100).toFixed(1),
          'cuadros/s mirados': Math.round(frames / seconds),
          bien: good ? 'sí' : 'NO',
        });
      }
    }
    const info = await page.evaluate(() => window.placa());
    console.log(info.renderer, info.level, `webgpu: ${info.webgpu ?? 0}`, settings.join(' '));
    console.table(rows);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
if (failed) process.exitCode = 1;
