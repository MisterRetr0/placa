/**
 * Las cinco placas, como datos puros : )
 *
 * Los colores salen de tinciones y películas reales (docs/ESTETICA.md). El texto va
 * aparte del cuerpo porque un cuerpo translúcido puede ser tenue y una letra no.
 */
export type Hex = `#${string}`;

export interface Palette {
  /** Nombre para mostrar. */
  readonly name: string;
  readonly background: Hex;
  readonly body: Hex;
  /** El único color vivo: marca un umbral cruzado, no decora. */
  readonly dye: Hex;
  /** Para letras sobre `background`: contraste de 4.5 a 1 o más, también con la placa invertida. */
  readonly text: Hex;
}

export type PaletteName = 'radiography' | 'histology' | 'fluorescence' | 'silver' | 'diatom';

export const PALETTES: Readonly<Record<PaletteName, Palette>> = {
  radiography: {
    name: 'Radiografía',
    background: '#10262b',
    body: '#d9eee9',
    dye: '#ff7d8e',
    text: '#d9eee9',
  },
  histology: {
    name: 'Histología',
    background: '#f3e3ea',
    body: '#5b3a86',
    dye: '#e0527f',
    text: '#43286a',
  },
  fluorescence: {
    name: 'Fluorescencia',
    background: '#07120f',
    body: '#5e8bff',
    dye: '#6bf0a6',
    text: '#d5e2ff',
  },
  silver: {
    name: 'Plata',
    background: '#e9dfc4',
    body: '#2b211b',
    dye: '#a8481f',
    text: '#2b211b',
  },
  diatom: {
    name: 'Diatomea',
    background: '#dde8e4',
    body: '#3e6e6b',
    dye: '#e0a03a',
    text: '#1f4543',
  },
};

type Triple = [number, number, number];

/** Rojo, verde y azul de 0 a 1, tal como van a la pantalla. */
export function hexToRgb(hex: Hex): Triple {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new RangeError(`Color inválido: ${hex}`);
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Luminancia relativa de WCAG 2, de 0 (negro) a 1 (blanco). */
export function luminance(hex: Hex): number {
  const [r, g, b] = hexToRgb(hex).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste de WCAG 2, de 1 (iguales) a 21 (negro sobre blanco). */
export function contrastRatio(a: Hex, b: Hex): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Una placa oscura suma luz; una clara la absorbe. */
export const isDark = (palette: Palette): boolean => luminance(palette.background) < 0.18;

/** Voltea la claridad en HSL y deja el matiz, para que el tinte siga siendo el mismo. */
function flip(hex: Hex, min = 0, max = 1): Hex {
  const [r, g, b] = hexToRgb(hex);
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  const before = (high + low) / 2;
  const after = Math.min(max, Math.max(min, 1 - before));
  // En HSL, a igual saturación, la distancia al gris crece con 1 − |2L − 1|.
  const room = 1 - Math.abs(2 * before - 1);
  const scale = room > 0 ? (1 - Math.abs(2 * after - 1)) / room : 0;
  const channel = (c: number) =>
    Math.round(255 * Math.min(1, Math.max(0, after + (c - before) * scale)))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** La misma placa vista al trasluz: negativo y positivo cambian de lugar :D */
export function invertPalette(palette: Palette): Palette {
  return {
    name: palette.name,
    background: flip(palette.background),
    body: flip(palette.body),
    // El tinte se queda a media claridad: más oscuro o más pálido dejaría de verse vivo.
    dye: flip(palette.dye, 0.42, 0.62),
    text: flip(palette.text),
  };
}
