/**
 * El escenario: lienzo, cámara, fondo y placa. No conoce ningún laboratorio : )
 *
 * No tiene reloj propio. Quien lo usa llama `update(dt)` y `render()` en cada cuadro;
 * si su simulación está en pausa, conviene seguir llamándolos para que la cámara y la
 * cuadrícula respondan.
 */
import { Scene, Vector3, WebGLRenderer, type Object3D, type PerspectiveCamera } from 'three';
import { Backdrop } from './backdrop.js';
import { RadiographicBody, type BodyOptions } from './body.js';
import { Film } from './film.js';
import { FlashGuard } from './flash-guard.js';
import { OrbitCamera, type OrbitOptions } from './orbit.js';
import { ParticleCloud, type ParticleOptions } from './particles.js';
import type { PixelBudget } from './quality.js';
import { invertPalette, PALETTES, type Palette } from './palette.js';
import { Trail, type TrailOptions } from './trail.js';

/** Algo que hunde la cuadrícula. Se lee en cada cuadro: basta con ponerlo una vez. */
export interface Attractor {
  /** Un objeto de la escena o un punto que tú mueves. */
  readonly at: Object3D | Vector3;
  /** Radio del cuerpo, en unidades de la escena. */
  readonly radius: number;
  /** Cuánto hunde, en cuadros. Por defecto 0.8. */
  readonly depth?: number;
}

export interface StageOptions {
  /** Su tamaño lo pone el CSS. */
  canvas: HTMLCanvasElement;
  /** Por defecto Radiografía. */
  palette?: Palette;
  /** Si no se da, sigue a `prefers-reduced-motion`, también cuando cambia. */
  reducedMotion?: boolean;
  orbit?: OrbitOptions;
  /** Tope de píxeles reales por píxel de CSS. Por defecto 2. */
  maxPixelRatio?: number;
  /**
   * MSAA de la escena. Por defecto apagado: los materiales de Placa ya suavizan su borde, y
   * en una gráfica integrada cuesta casi la mitad del cuadro. Enciéndelo si agregas mallas
   * con aristas y otros materiales.
   */
  antialias?: boolean;
}

export interface Stage {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly orbit: OrbitCamera;
  readonly renderer: WebGLRenderer;
  /** Para crear materiales propios que sigan a la placa. */
  readonly film: Film;
  /** La placa que se ve, ya invertida si toca. Úsala para el color del texto. */
  readonly palette: Palette;
  readonly inverted: boolean;
  readonly reducedMotion: boolean;
  add(...objects: Object3D[]): void;
  remove(...objects: Object3D[]): void;
  createBody(options: BodyOptions): RadiographicBody;
  createTrail(options?: TrailOptions): Trail;
  createParticles(options?: ParticleOptions): ParticleCloud;
  /** Cambia resolución y grano en caliente. Partículas y capas las ajusta quien las creó. */
  setQuality(budget: PixelBudget): void;
  /** Píxeles reales por píxel de CSS que se están dibujando. */
  readonly pixelRatio: number;
  setAttractors(attractors: readonly Attractor[]): void;
  setPalette(palette: Palette): void;
  setInverted(inverted: boolean): void;
  setReducedMotion(reduced: boolean): void;
  /** Avanza cámara y cuadrícula `dt` segundos de reloj. */
  update(dt: number): void;
  render(): void;
  /** Vuelve a leer el tamaño del lienzo. Se llama sola cuando el lienzo cambia. */
  resize(): void;
  /** Suelta el lienzo. Los cuerpos y las estelas se liberan con su propio `dispose()`. */
  dispose(): void;
}

/** Lo más que se dibuja, en píxeles reales: cuida a las gráficas integradas con pantallas densas. */
const MAX_PIXELS = 3.2e6;
/** El bulto del cursor, en cuadros de alto y píxeles de radio. */
const BULGE = 1.15;
const BULGE_RADIUS = 92;

/** Densidad de píxeles con los dos topes. Por área no baja de `floor`: se vería borroso. */
export function cappedPixelRatio(
  width: number,
  height: number,
  deviceRatio: number,
  max: number,
  maxPixels = MAX_PIXELS,
  floor = 1,
  supersample = 1,
): number {
  const affordable = Math.sqrt(maxPixels / Math.max(1, width * height));
  return Math.min(Math.max(deviceRatio, supersample), max, Math.max(floor, affordable));
}

export function createStage(options: StageOptions): Stage {
  const { canvas, maxPixelRatio = 2, antialias = false } = options;
  let budget: Omit<PixelBudget, 'grain'> = {
    maxPixelRatio,
    maxPixels: MAX_PIXELS,
    minPixelRatio: 1,
    supersample: 1,
  };
  const renderer = new WebGLRenderer({
    canvas,
    antialias: false, // la escena se dibuja aparte: el MSAA va en ese lienzo
    // Pide la gráfica dedicada. Es solo una petición: Chrome en Windows puede ignorarla :C
    powerPreference: 'high-performance',
  });
  const scene = new Scene();
  const orbit = new OrbitCamera(options.orbit);
  const { camera } = orbit;
  let palette = options.palette ?? PALETTES.radiography;
  let inverted = false;
  const film = new Film(palette);
  const backdrop = new Backdrop(film);
  const guard = new FlashGuard(renderer, antialias ? 4 : 0);
  guard.setPlate(film.uniforms.uEmissive.value);
  scene.add(backdrop);

  let attractors: readonly Attractor[] = [];
  let width = 0;
  let height = 0;
  let ratio = 0;
  let deviceRatio = 0;
  let stale = true;
  let elapsed = 0;
  const point = new Vector3();
  const pointer = { x: 0, y: 0, inside: false };

  const resize = (): void => {
    stale = false;
    deviceRatio = devicePixelRatio;
    const { clientWidth, clientHeight } = canvas;
    const next = cappedPixelRatio(
      clientWidth,
      clientHeight,
      deviceRatio,
      budget.maxPixelRatio,
      budget.maxPixels,
      budget.minPixelRatio,
      budget.supersample,
    );
    if (clientWidth === 0 || clientHeight === 0) return;
    if (clientWidth === width && clientHeight === height && next === ratio) return;
    width = clientWidth;
    height = clientHeight;
    ratio = next;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    film.uniforms.uGrainSize.value = Math.max(1, Math.round(ratio));
    orbit.setAspect(width / height);
    backdrop.resize(width, height);
    guard.resize(width, height, ratio);
  };

  const refreshFilm = (): void => {
    film.setPalette(inverted ? invertPalette(palette) : palette);
    guard.setPlate(film.uniforms.uEmissive.value);
  };

  const setReducedMotion = (reduced: boolean): void => {
    backdrop.still = reduced;
    orbit.immediate = reduced;
  };

  /** Hunde la malla debajo de cada cuerpo, donde se ve en pantalla. */
  const pushAttractor = ({ at, radius, depth = 0.8 }: Attractor): void => {
    if (at instanceof Vector3) point.copy(at);
    else at.getWorldPosition(point);
    point.applyMatrix4(camera.matrixWorldInverse);
    const distance = -point.z;
    if (distance <= camera.near) return; // detrás de la cámara no hay sombra
    const pixelsPerUnit = (camera.projectionMatrix.elements[5] * height) / (2 * distance);
    const x = width / 2 + point.x * pixelsPerUnit;
    const y = height / 2 - point.y * pixelsPerUnit;
    const reach = Math.min(radius * pixelsPerUnit * 1.15, Math.min(width, height) / 2);
    if (x < -reach * 3 || x > width + reach * 3 || y < -reach * 3 || y > height + reach * 3) return;
    backdrop.push(x, y, depth, reach);
  };

  /** Bajo la mano la hoja se abomba; si esa mano gira la cámara, cede casi todo. */
  const pushPointer = (): void => {
    if (!pointer.inside || orbit.gesture === 'pinch') return;
    const strength = orbit.gesture === 'rotate' ? 0.35 : 1;
    const radius = Math.min(BULGE_RADIUS, Math.min(width, height) * 0.2);
    backdrop.push(pointer.x, pointer.y, -BULGE * strength, radius);
  };

  const listeners = new AbortController();
  const { signal } = listeners;
  const track = (event: PointerEvent): void => {
    pointer.x = event.offsetX;
    pointer.y = event.offsetY;
    pointer.inside = true;
  };
  const leave = (): void => {
    pointer.inside = false;
  };
  orbit.attach(canvas);
  canvas.addEventListener('pointerdown', track, { signal });
  canvas.addEventListener('pointermove', track, { signal });
  canvas.addEventListener('pointerleave', leave, { signal });
  canvas.addEventListener('pointercancel', leave, { signal });
  // Un dedo que se levanta ya no está; el ratón sigue encima : )
  canvas.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerType !== 'mouse') leave();
    },
    { signal },
  );

  const observer = new ResizeObserver(() => {
    stale = true; // se aplica en el próximo cuadro, para no mostrar uno en blanco
  });
  observer.observe(canvas);

  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  setReducedMotion(options.reducedMotion ?? preference.matches);
  if (options.reducedMotion === undefined) {
    preference.addEventListener('change', () => setReducedMotion(preference.matches), { signal });
  }
  resize();

  return {
    scene,
    camera,
    orbit,
    renderer,
    film,
    get palette() {
      return film.palette;
    },
    get inverted() {
      return inverted;
    },
    get reducedMotion() {
      return backdrop.still;
    },
    add: (...objects) => void scene.add(...objects),
    remove: (...objects) => void scene.remove(...objects),
    createBody: (body) => new RadiographicBody(film, body),
    createTrail: (trail) => new Trail(film, trail),
    createParticles: (particles) => new ParticleCloud(film, particles),
    setQuality(next) {
      budget = next;
      film.uniforms.uGrain.value = next.grain;
      stale = true;
    },
    get pixelRatio() {
      return ratio;
    },
    setAttractors(next) {
      attractors = next;
    },
    setPalette(next) {
      palette = next;
      refreshFilm();
    },
    setInverted(next) {
      inverted = next;
      refreshFilm();
    },
    setReducedMotion,
    update(dt) {
      if (stale || devicePixelRatio !== deviceRatio) resize();
      elapsed = Math.min(0.1, Math.max(0, dt)); // al volver de otra pestaña no hay salto
      orbit.update(elapsed);
      backdrop.clearForces();
      for (const attractor of attractors) pushAttractor(attractor);
      pushPointer();
      backdrop.update(elapsed);
    },
    render: () => guard.render(scene, camera, elapsed),
    resize,
    dispose() {
      listeners.abort();
      observer.disconnect();
      orbit.detach();
      backdrop.dispose();
      guard.dispose();
      renderer.dispose();
    },
  };
}
