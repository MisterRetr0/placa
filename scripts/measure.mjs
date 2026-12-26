/**
 * Mide la suite compilada en las dos gráficas de un portátil y saca capturas : )
 *
 *   node scripts/measure.mjs [carpeta-de-capturas] [--lab=pendulos] [--backend=cpu] [--gpu=rtx]
 *                             [--quality=high] [--seconds=8] [--headed]
 *
 * Sin --lab se mide el que abre primero. Con --backend=cpu se mide el respaldo sin WebGPU.
 * Con --quality se mide solo ese nivel, sin el automático.
 *
 * Por defecto sin ventana: así nadie la tapa ni le pasa el cursor por encima a media
 * medida. Con --headed se ve, y se suma el costo de presentarla en pantalla.
 *
 * Cada corrida comprueba qué gráfica dibujó de verdad: las banderas son peticiones y
 * Windows puede tener otra preferencia para ese navegador. Si no se consigue la pedida,
 * se prueba con el siguiente navegador y, si ninguno, se dice :C
 */
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}`))?.split('=')[1] ?? '';
const headless = !args.includes('--headed');
const seconds = Number(flag('seconds') || 8);
const lab = flag('lab');
/** El laboratorio se elige por la ruta, detrás de la calidad. */
const hash = lab ? `#${lab}` : '';
/** Sin `cpu`, cada laboratorio usa WebGPU si puede. */
const backend = flag('backend');
const only = flag('quality');
/** Con --gpu=rtx o --gpu=intel se mide una sola gráfica. */
const onlyGpu = flag('gpu');
const prefix = `${lab ? `${lab}-` : ''}${backend ? `${backend}-` : ''}`;
const shots = args.find((a) => !a.startsWith('--')) ?? join(tmpdir(), 'placa-capturas');

const GPUS = {
  rtx: { flag: '--force_high_performance_gpu', expected: /RTX|GeForce/i },
  intel: { flag: '--force_low_power_gpu', expected: /Intel/i },
};
const BROWSERS = [
  ['Chrome', { channel: 'chrome' }],
  ['Edge', { channel: 'msedge' }],
  ['Chromium', {}],
];
/** Antes de medir: compilar sombreadores y arrancar el navegador da tirones. */
const WARMUP = 6000;
const DESKTOP = [
  [1440, 900],
  [1920, 1080],
];
const PHONE = [390, 844];
const PLAN = [
  { gpu: 'rtx', quality: 'ultra', sizes: DESKTOP },
  { gpu: 'intel', quality: 'low', sizes: [...DESKTOP, PHONE] },
  { gpu: 'intel', quality: 'medium', sizes: [...DESKTOP, PHONE] },
  // No se pide, pero es a donde llega el automático en la integrada.
  { gpu: 'intel', quality: 'high', sizes: DESKTOP },
];

const COMMON = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  // Una ventana tapada no debe medirse a medias.
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-features=CalculateNativeWinOcclusion',
];
/** Sin esperar al refresco: el intervalo entre cuadros es lo que cuesta un cuadro. */
const UNCAPPED = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];

const errors = [];

async function open(browserOptions, flags, url, [width, height]) {
  const browser = await chromium.launch({
    ...browserOptions,
    headless,
    args: [...COMMON, ...flags],
  });
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: width < 500,
  });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${url}: ${m.text()}`));
  page.on('pageerror', (error) => errors.push(`${url}: ${error.message}`));
  await page.goto(url);
  await page.waitForFunction(() => typeof window.placa === 'function');
  return { browser, page };
}

/** El primer navegador que de verdad dibuje con la gráfica pedida. */
const found = new Map();
async function browserFor(gpu, url) {
  if (found.has(gpu)) return found.get(gpu);
  const { flag: gpuFlag, expected } = GPUS[gpu];
  let choice = null;
  for (const [name, options] of BROWSERS) {
    try {
      const { browser, page } = await open(options, [gpuFlag], url, [800, 600]);
      const { renderer } = await page.evaluate(() => window.placa());
      await browser.close();
      console.log(`${gpu}: ${name} usa ${renderer}`);
      if (expected.test(renderer)) {
        choice = { name, options };
        break;
      }
    } catch (error) {
      console.log(`${gpu}: ${name} no abrió (${error.message.split('\n')[0]})`);
    }
  }
  found.set(gpu, choice);
  return choice;
}

/** Intervalos entre cuadros durante `ms`, resumidos. */
const sample = (page, ms) =>
  page.evaluate(async (duration) => {
    const intervals = await new Promise((resolve) => {
      const list = [];
      let first;
      let last;
      const tick = (now) => {
        if (last === undefined) first = now;
        else list.push(now - last);
        last = now;
        if (now - first < duration) requestAnimationFrame(tick);
        else resolve(list);
      };
      requestAnimationFrame(tick);
    });
    const sorted = [...intervals].sort((a, b) => a - b);
    const mean = sorted.reduce((sum, x) => sum + x, 0) / sorted.length;
    return { fps: 1000 / mean, mean, p99: sorted[Math.floor(sorted.length * 0.99)] };
  }, ms);

async function measure(browser, gpu, quality, size, url) {
  const { flag: gpuFlag, expected } = GPUS[gpu];
  const target = `${url}?quality=${quality}${backend && `&backend=${backend}`}${hash}`;
  const result = { gpu, quality, size: size.join('×'), browser: browser.name };

  const paced = await open(browser.options, [gpuFlag], target, size);
  await paced.page.waitForTimeout(WARMUP);
  const { fps, p99 } = await sample(paced.page, seconds * 1000);
  const info = await paced.page.evaluate(() => window.placa());
  await paced.page.screenshot({
    path: join(shots, `${prefix}${gpu}-${quality}-${size.join('x')}.png`),
  });
  await paced.browser.close();

  const free = await open(browser.options, [gpuFlag, ...UNCAPPED], target, size);
  await free.page.waitForTimeout(WARMUP);
  const uncapped = await sample(free.page, (seconds * 1000) / 2);
  const after = await free.page.evaluate(() => window.placa());
  await free.browser.close();

  for (const renderer of [info.renderer, after.renderer]) {
    if (!expected.test(renderer)) throw new Error(`Se pidió ${gpu} y dibujó ${renderer}`);
  }
  return {
    ...result,
    renderer: info.renderer,
    fps: +fps.toFixed(1),
    p99: +p99.toFixed(1),
    frameMs: +uncapped.mean.toFixed(2),
    cpuMs: +info.cpuMs.toFixed(2),
    particles: info.particles,
    webgpu: info.webgpu ?? 0,
    pixelRatio: +info.pixelRatio.toFixed(2),
  };
}

/** Deja el automático un rato y apunta por dónde pasó. */
async function settle(browser, gpu, url, size) {
  const { browser: instance, page } = await open(
    browser.options,
    [GPUS[gpu].flag],
    `${url}${backend && `?backend=${backend}`}${hash}`,
    size,
  );
  await page.waitForTimeout(45_000);
  const end = await sample(page, 10_000);
  const info = await page.evaluate(() => window.placa());
  await page.screenshot({ path: join(shots, `${prefix}${gpu}-auto-${size.join('x')}.png`) });
  await instance.close();
  if (!GPUS[gpu].expected.test(info.renderer)) {
    throw new Error(`Se pidió ${gpu} y dibujó ${info.renderer}`);
  }
  return {
    gpu,
    size: size.join('×'),
    history: info.history.join(' > '),
    level: info.level,
    fps: +end.fps.toFixed(1),
    p99: +end.p99.toFixed(1),
  };
}

await mkdir(shots, { recursive: true });
const config = { root: join(root, 'apps/suite'), configFile: join(root, 'vite.config.ts') };
await build({ ...config, logLevel: 'warn' });
const server = await preview({ ...config, preview: { port: 4319, strictPort: false } });
const url = server.resolvedUrls.local[0];
const results = [];
const automatic = [];
const missing = [];

try {
  for (const { gpu, quality, sizes } of PLAN) {
    if ((only && quality !== only) || (onlyGpu && gpu !== onlyGpu)) continue;
    const browser = await browserFor(gpu, url);
    if (!browser) {
      missing.push(`${gpu} ${quality}`);
      continue;
    }
    for (const size of sizes) {
      const row = await measure(browser, gpu, quality, size, url);
      results.push(row);
      console.log(JSON.stringify(row));
    }
  }
  for (const gpu of only ? [] : Object.keys(GPUS).filter((g) => !onlyGpu || g === onlyGpu)) {
    const browser = await browserFor(gpu, url);
    if (!browser) continue;
    const row = await settle(browser, gpu, url, DESKTOP[0]);
    automatic.push(row);
    console.log(JSON.stringify(row));
  }
} finally {
  await server.close();
}

console.table(results.map((row) => ({ ...row, renderer: undefined })));
if (automatic.length) console.table(automatic);
if (missing.length) console.log(`No se logró la gráfica pedida: ${missing.join(', ')}`);
console.log(errors.length ? `Errores de consola:\n${errors.join('\n')}` : 'Sin errores de consola');
console.log(`Capturas en ${shots}`);
if (errors.length || missing.length) process.exitCode = 1;
