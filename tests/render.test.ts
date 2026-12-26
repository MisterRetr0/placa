/** Lo visual que se puede comprobar sin pantalla: placas, cámara, estelas y reparto : ) */
import { describe, expect, it } from 'vitest';
import {
  cappedPixelRatio,
  contrastRatio,
  Film,
  hexToRgb,
  invertPalette,
  isDark,
  OrbitCamera,
  PALETTES,
  RadiographicBody,
  RadiographicMaterial,
  Trail,
} from '@placa/render';
import { OneFactor, SphereGeometry, SrcColorFactor, Vector3 } from 'three';
import { gridLayout } from '../packages/render/src/backdrop.ts';
import { FLASH_BRAKE } from '../packages/render/src/flash-guard.ts';

const palettes = Object.values(PALETTES);

describe('placas', () => {
  it('calcula el contraste como WCAG', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 6);
    // El gris más claro que todavía pasa 4.5 sobre blanco, según WebAIM.
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(() => hexToRgb('#12')).toThrow(RangeError);
  });

  it.each(palettes)('$name: el texto se lee, también invertida', (palette) => {
    // El tablero aclara u oscurece el fondo un poco: 5.5 deja margen sobre el 4.5 pedido.
    expect(contrastRatio(palette.text, palette.background)).toBeGreaterThan(5.5);
    const inverted = invertPalette(palette);
    expect(contrastRatio(inverted.text, inverted.background)).toBeGreaterThan(5.5);
  });

  it.each(palettes)('$name: invertir cambia de lado y conserva el matiz del tinte', (palette) => {
    const inverted = invertPalette(palette);
    expect(isDark(inverted)).toBe(!isDark(palette));
    const order = (hex: `#${string}`) => {
      const rgb = hexToRgb(hex);
      return [rgb.indexOf(Math.max(...rgb)), rgb.indexOf(Math.min(...rgb))];
    };
    expect(order(inverted.dye)).toEqual(order(palette.dye));
  });
});

describe('película', () => {
  it('suma luz en placas oscuras y la absorbe en las claras, sin rehacer materiales', () => {
    const film = new Film(PALETTES.radiography);
    const material = new RadiographicMaterial(film);
    expect(material.blendDst).toBe(OneFactor);
    film.setPalette(PALETTES.silver);
    expect(material.blendDst).toBe(SrcColorFactor);
    expect(material.uniforms['uBody']).toBe(film.uniforms.uBody);
    material.dispose();
    film.setPalette(PALETTES.radiography);
    expect(material.blendDst).toBe(SrcColorFactor); // ya nadie lo actualiza: no hay fuga
  });

  it('el tinte marca solo el centro del cuerpo', () => {
    const body = new RadiographicBody(new Film(PALETTES.diatom), {
      geometry: new SphereGeometry(1),
      layers: [0.6, 0.3],
    });
    body.setDye(2);
    const dyes: number[] = [];
    body.traverse((part) => {
      if ('material' in part) dyes.push((part.material as RadiographicMaterial).dye);
    });
    expect(dyes).toEqual([0, 0, 0, 1]);
  });
});

describe('cámara', () => {
  const settle = (orbit: OrbitCamera, fps: number, seconds: number) => {
    for (let i = 0; i < seconds * fps; i++) orbit.update(1 / fps);
  };

  it('cambia de pose de golpe, con sus propios límites', () => {
    const orbit = new OrbitCamera({ distance: 10 });
    orbit.setAspect(0.5);
    orbit.rotate(1, 0.3);
    orbit.enabled = false;
    orbit.setPose({ distance: 4, azimuth: 0, polar: Math.PI / 2, target: [1, 2, 3] });
    expect(orbit.camera.position.distanceTo(new Vector3(1, 2, 7))).toBeLessThan(1e-9);
    expect([orbit.minDistance, orbit.maxDistance, orbit.enabled]).toEqual([1.8, 8.8, true]);
    expect(orbit.camera.aspect).toBe(0.5);
    orbit.update(1); // no queda ningún destino pendiente de la pose anterior
    expect(orbit.camera.position.distanceTo(new Vector3(1, 2, 7))).toBeLessThan(1e-9);
  });

  it('respeta los límites de distancia y de polo', () => {
    const orbit = new OrbitCamera({ distance: 10, minDistance: 5, maxDistance: 20 });
    orbit.zoom(0.001);
    orbit.rotate(0, -99);
    settle(orbit, 60, 3);
    expect(orbit.camera.position.length()).toBeCloseTo(5, 6);
    expect(orbit.camera.position.y).toBeCloseTo(5 * Math.cos(orbit.minPolar), 6);
    orbit.zoom(1000);
    settle(orbit, 60, 3);
    expect(orbit.camera.position.length()).toBeCloseTo(20, 6);
  });

  it('se mueve igual a 30 y a 144 cuadros por segundo', () => {
    const [slow, fast] = [new OrbitCamera(), new OrbitCamera()];
    for (const orbit of [slow, fast]) orbit.rotate(1, 0.3);
    settle(slow, 30, 0.5);
    settle(fast, 144, 0.5);
    expect(slow.camera.position.distanceTo(fast.camera.position)).toBeLessThan(1e-9);
  });

  it('distingue un toque, un arrastre y un pellizco', () => {
    const element = Object.assign(new EventTarget(), {
      style: {},
      clientHeight: 800,
      setPointerCapture: () => undefined,
    }) as unknown as HTMLElement;
    const send = (type: string, pointerId: number, clientX: number, clientY = 0) =>
      element.dispatchEvent(
        Object.assign(new Event(type), { pointerId, clientX, clientY, button: 0 }),
      );
    const orbit = new OrbitCamera({ distance: 10 });
    orbit.immediate = true;
    orbit.attach(element);
    const before = orbit.camera.position.clone();

    send('pointerdown', 1, 100);
    send('pointermove', 1, 104);
    orbit.update(0.1);
    expect(orbit.gesture).toBe('press');
    expect(orbit.camera.position.distanceTo(before)).toBe(0);

    send('pointermove', 1, 140);
    orbit.update(0.1);
    expect(orbit.gesture).toBe('rotate');
    expect(orbit.camera.position.distanceTo(before)).toBeGreaterThan(0.5);

    send('pointerdown', 2, 240);
    expect(orbit.gesture).toBe('pinch');
    send('pointermove', 2, 340); // el doble de separación: la mitad de distancia
    orbit.update(0.1);
    expect(orbit.camera.position.length()).toBeCloseTo(5, 6);

    send('pointerup', 1, 140);
    send('pointerup', 2, 340);
    expect(orbit.gesture).toBe('idle');
    orbit.detach();
  });
});

describe('estela', () => {
  const run = (fps: number, seconds: number) => {
    const trail = new Trail(new Film(PALETTES.radiography), { seconds: 2, points: 64 });
    const head = new Vector3();
    for (let i = 1; i <= Math.round(fps * seconds); i++)
      trail.push(head.set(i / fps, 0, 0), 1 / fps);
    const buffer = trail.geometry.getAttribute('start');
    if (!('data' in buffer)) throw new Error('la estela debe usar un arreglo intercalado');
    return { trail, data: buffer.data.array };
  };

  it('no reserva memoria nueva al avanzar', () => {
    const { trail, data } = run(60, 1);
    for (let i = 0; i < 1000; i++) trail.push(new Vector3(i, 0, 0), 1 / 60);
    const buffer = trail.geometry.getAttribute('end');
    expect('data' in buffer && buffer.data.array).toBe(data);
  });

  it.each([30, 60, 144])('a %i cuadros por segundo cubre toda su duración', (fps) => {
    const { data } = run(fps, 7);
    const times = Array.from({ length: 64 }, (_, slot) => data[(slot + 1) * 4 + 3]);
    expect(Math.max(...times)).toBeCloseTo(7, 3);
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThanOrEqual(2 - 1e-4);
    // El punto guarda dónde estaba el cuerpo en ese momento: x avanza a 1 por segundo.
    times.forEach((time, slot) => expect(data[(slot + 1) * 4]).toBeCloseTo(time, 3));
  });

  it('las copias de las puntas siguen a sus originales', () => {
    const { data } = run(60, 5);
    const point = (index: number) => Array.from(data.slice(index * 4, index * 4 + 4));
    expect(point(0)).toEqual(point(64));
    expect(point(65)).toEqual(point(1));
    expect(point(66)).toEqual(point(2));
  });
});

describe('lienzo', () => {
  it('la cuadrícula cubre la pantalla con margen y no crece sin límite', () => {
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
      [7680, 4320],
    ]) {
      const { square, cols, rows } = gridLayout(width, height);
      expect(((cols - 1) / 2) * square).toBeGreaterThanOrEqual(width + 4 * square);
      expect(((rows - 1) / 2) * square).toBeGreaterThanOrEqual(height + 4 * square);
      expect((cols - 1) % 4).toBe(0); // cuadros enteros a cada lado del centro
      expect(cols * rows).toBeLessThan(9000);
    }
  });

  it('limita los píxeles en pantallas densas', () => {
    expect(cappedPixelRatio(1440, 900, 1, 2)).toBe(1);
    expect(cappedPixelRatio(390, 844, 3, 2)).toBe(2);
    expect(cappedPixelRatio(1440, 900, 2, 2)).toBeLessThan(1.6);
    expect(cappedPixelRatio(3840, 2160, 1, 2)).toBe(1); // nítido aunque sea enorme
  });
});

describe('freno de destellos', () => {
  // Lo que se ve se mide con scripts/measure-flashes.mjs; esto cuida que nadie rompa la cuenta.
  it('una zona frenada no puede apartarse tanto como para destellar', () => {
    // WCAG 2.3.1: un destello necesita que la luminancia cambie 0.1 : )
    expect(FLASH_BRAKE.towardBody + FLASH_BRAKE.towardBackground).toBeLessThan(0.1);
    expect(FLASH_BRAKE.turn).toBeLessThan(0.1);
  });

  it('frena del todo antes de los tres destellos por segundo', () => {
    // A seis vueltas parejas por segundo, la cuenta que olvida con exp(-t) se queda cerca de 6.
    let turns = 0;
    let least = Infinity;
    for (let i = 0; i < 60; i++) {
      turns *= Math.exp(-1 / 6);
      if (i > 30) least = Math.min(least, turns);
      turns += 1;
    }
    expect(least).toBeGreaterThan(FLASH_BRAKE.busy);
    // Y no molesta a lo que solo destella una vez por segundo.
    let slow = 0;
    for (let i = 0; i < 60; i++) slow = slow * Math.exp(-1 / 2) + 1;
    expect(slow).toBeLessThan((FLASH_BRAKE.calm + FLASH_BRAKE.busy) / 2);
  });
});
