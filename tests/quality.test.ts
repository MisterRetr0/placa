/** El piloto automático de calidad y la lectura de la gráfica, sin pantalla : ) */
import { describe, expect, it } from 'vitest';
import {
  AutoQuality,
  cappedPixelRatio,
  classifyGpu,
  FrameMeter,
  gpuName,
  QUALITY,
  QUALITY_LEVELS,
  type QualityLevel,
} from '@placa/render';

/**
 * Una pantalla de mentira: cada nivel cuesta `cost[nivel]` ms y los cuadros salen
 * alineados al refresco. Devuelve los cambios de nivel con su segundo.
 */
function run(
  cost: Record<QualityLevel, number>,
  hz: number,
  seconds: number,
  auto = new AutoQuality(),
) {
  const meter = new FrameMeter();
  const changes: [number, QualityLevel][] = [];
  const refresh = 1000 / hz;
  let clock = 0;
  while (clock < seconds * 1000) {
    const ms = Math.ceil(cost[auto.level] / refresh - 1e-9) * refresh;
    clock += ms;
    const stats = meter.push(ms);
    const next = stats && auto.observe(stats);
    if (next) changes.push([clock / 1000, next]);
  }
  return { auto, changes };
}

describe.each([60, 144])('automático en una pantalla de %i Hz', (hz) => {
  it('sube hasta ultra si sobra gráfica, y ahí se queda', () => {
    const { auto, changes } = run({ low: 1, medium: 2, high: 3, ultra: 5 }, hz, 120);
    expect(auto.level).toBe('ultra');
    expect(changes.map(([, level]) => level)).toEqual(['high', 'ultra']);
  });

  it('no pasa de su techo', () => {
    const auto = new AutoQuality('medium', 'high');
    run({ low: 1, medium: 2, high: 3, ultra: 5 }, hz, 120, auto);
    expect(auto.level).toBe('high');
  });

  it('baja cuando no llega a 60', () => {
    const { auto } = run({ low: 5, medium: 30, high: 60, ultra: 90 }, hz, 30);
    expect(auto.level).toBe('low');
  });

  it('no oscila: un nivel que falló se reintenta cada vez más tarde', () => {
    const { auto, changes } = run({ low: 3, medium: 6, high: 25, ultra: 40 }, hz, 600);
    expect(auto.level).toBe('medium');
    const tries = changes.filter(([, level]) => level === 'high').map(([at]) => at);
    expect(tries.length).toBeLessThanOrEqual(4);
    const gaps = tries.slice(1).map((at, i) => at - tries[i]);
    gaps.forEach((gap, i) => expect(gap).toBeGreaterThan(60 * 2 ** i));
    // Cada intento fallido se deshace en pocos segundos.
    changes.forEach(([at, level], i) => {
      if (level === 'high') expect((changes[i + 1]?.[0] ?? 600) - at).toBeLessThan(4);
    });
  });
});

describe('medidor de cuadros', () => {
  const window = (intervals: number[]) => {
    const meter = new FrameMeter();
    for (const ms of intervals) {
      const stats = meter.push(ms);
      if (stats) return stats;
    }
    return undefined;
  };

  it('ignora un tirón suelto', () => {
    const stats = window([...Array<number>(20).fill(16.7), 300, ...Array<number>(40).fill(16.7)]);
    expect(stats?.fps).toBeCloseTo(59.9, 0);
  });

  it('una pestaña oculta no cuenta como lentitud', () => {
    const meter = new FrameMeter();
    for (let i = 0; i < 30; i++) meter.push(16.7);
    expect(meter.push(5000)).toBeUndefined();
    const stats = Array.from({ length: 70 }, () => meter.push(16.7)).find(Boolean);
    expect(stats?.fps).toBeCloseTo(59.9, 0);
  });

  it('un tirón aislado no baja el nivel', () => {
    const auto = new AutoQuality('high');
    for (let i = 0; i < 20; i++) auto.observe({ fps: i === 10 ? 45 : 60, seconds: 1 });
    expect(auto.level).not.toBe('medium');
  });
});

describe('arranque', () => {
  it('los tirones de los primeros segundos no bajan el nivel', () => {
    const auto = new AutoQuality('medium');
    for (let i = 0; i < 3; i++) auto.observe({ fps: 20, seconds: 1 });
    expect(auto.level).toBe('medium');
  });
});

describe('niveles', () => {
  it('cada nivel pide al menos lo mismo que el anterior', () => {
    const keys = ['particles', 'layers', 'trail', 'maxPixels', 'maxPixelRatio', 'grain'] as const;
    QUALITY_LEVELS.slice(1).forEach((level, i) => {
      for (const key of keys) {
        expect(QUALITY[level][key]).toBeGreaterThanOrEqual(QUALITY[QUALITY_LEVELS[i]][key]);
      }
    });
  });

  it('bajo dibuja menos que la pantalla y ultra supermuestrea', () => {
    const ratio = (level: QualityLevel) => {
      const q = QUALITY[level];
      return cappedPixelRatio(
        1920,
        1080,
        1,
        q.maxPixelRatio,
        q.maxPixels,
        q.minPixelRatio,
        q.supersample,
      );
    };
    expect(ratio('low')).toBeLessThan(1);
    expect(ratio('medium')).toBe(1);
    expect(ratio('ultra')).toBe(2);
  });
});

describe('gráfica', () => {
  const angle = (vendor: string, model: string) =>
    `ANGLE (${vendor}, ${model} Direct3D11 vs_5_0 ps_5_0, D3D11)`;

  it.each([
    [angle('Intel', 'Intel(R) UHD Graphics (0x000046A3)'), 'integrated'],
    [angle('Intel', 'Intel(R) Iris(R) Xe Graphics (0x000046A6)'), 'integrated'],
    [angle('Intel', 'Intel(R) HD Graphics 620 (0x00005916)'), 'integrated'],
    [angle('Intel', 'Intel(R) Arc(TM) A770 Graphics (0x000056A0)'), 'dedicated'],
    [angle('Intel', 'Intel(R) Arc(TM) Graphics (0x00007D55)'), 'unknown'],
    [angle('AMD', 'AMD Radeon(TM) Graphics (0x00001638)'), 'integrated'],
    [angle('AMD', 'AMD Radeon 780M Graphics (0x000015BF)'), 'integrated'],
    [angle('AMD', 'AMD Radeon(TM) RX Vega 10 Graphics (0x000015D8)'), 'integrated'],
    [angle('AMD', 'AMD Radeon RX 6700 XT (0x000073DF)'), 'dedicated'],
    [angle('NVIDIA', 'NVIDIA GeForce RTX 4050 Laptop GPU (0x000028A1)'), 'dedicated'],
    ['ANGLE (NVIDIA Corporation, NVIDIA GeForce GTX 1060/PCIe/SSE2, OpenGL 4.5.0)', 'dedicated'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'integrated'],
    ['Apple GPU', 'integrated'],
    [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'unknown',
    ],
    [angle('Microsoft', 'Microsoft Basic Render Driver (0x0000008C)'), 'unknown'],
    ['Mali-G78', 'unknown'],
    ['', 'unknown'],
  ])('%s es %s', (renderer, kind) => {
    expect(classifyGpu(renderer)).toBe(kind);
  });

  it('saca un nombre legible', () => {
    expect(gpuName(angle('Intel', 'Intel(R) UHD Graphics (0x000046A3)'))).toBe(
      'Intel(R) UHD Graphics',
    );
    expect(gpuName('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)')).toBe(
      'Apple M2',
    );
  });
});
