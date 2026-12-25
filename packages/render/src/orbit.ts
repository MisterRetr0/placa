/**
 * Cámara que orbita un punto: arrastre, rueda, pellizco y teclado.
 *
 * Los gestos mueven un destino y la cámara lo alcanza con suavizado exponencial, igual
 * a 30 o a 144 cuadros por segundo. Al soltar, se asienta sola :D
 */
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';

export interface OrbitOptions {
  /** Distancia al centro, en unidades de la escena. Por defecto 8. */
  distance?: number;
  minDistance?: number;
  maxDistance?: number;
  /** Giro alrededor del eje vertical, en radianes. Por defecto 0.5. */
  azimuth?: number;
  /** Ángulo desde el polo de arriba, en radianes. Por defecto 1.15. */
  polar?: number;
  minPolar?: number;
  maxPolar?: number;
  /** Apertura del lado corto de la pantalla, en grados. Por defecto 36. */
  fov?: number;
  /** Punto que se mira, en unidades de la escena. Por defecto el origen. */
  target?: readonly [number, number, number];
}

export type Gesture = 'idle' | 'press' | 'rotate' | 'pinch';

/** Un dedo tiembla: hasta aquí es un toque, no un arrastre. En píxeles de CSS. */
export const TAP_SLOP = 6;
/** Rapidez con la que alcanza su destino, en 1/s. */
const EASE = 11;
/** Un arrastre del alto del lienzo da media vuelta. */
const TURN = Math.PI;

interface Finger {
  x: number;
  y: number;
}

export class OrbitCamera {
  readonly camera: PerspectiveCamera;
  /** Punto que se mira. Se puede mover en cualquier momento. */
  readonly target = new Vector3();
  minDistance = 0;
  maxDistance = 0;
  minPolar = 0;
  maxPolar = 0;
  /** Sin suavizado: la cámara va directo a su destino. */
  immediate = false;

  private fov = 36;
  private azimuth = 0;
  private polar = 0;
  private distance = 0;
  private goalAzimuth = 0;
  private goalPolar = 0;
  private goalDistance = 0;
  private active = true;
  private state: Gesture = 'idle';
  private readonly fingers = new Map<number, Finger>();
  private press: Finger = { x: 0, y: 0 };
  private element: HTMLElement | undefined;
  private listeners: AbortController | undefined;

  constructor(options: OrbitOptions = {}) {
    this.camera = new PerspectiveCamera();
    this.setPose(options);
  }

  /**
   * Coloca la cámara de golpe, con límites nuevos, y olvida los gestos a medias. Para pasar
   * de una escena a otra; los valores que falten vuelven a los de fábrica : )
   */
  setPose(options: OrbitOptions = {}): void {
    const { distance = 8, azimuth = 0.5, polar = 1.15, fov = 36, target = [0, 0, 0] } = options;
    const minDistance = options.minDistance ?? distance * 0.45;
    const maxDistance = options.maxDistance ?? distance * 2.2;
    if (!(minDistance > 0 && maxDistance >= minDistance)) {
      throw new RangeError('La cámara necesita 0 < minDistance ≤ maxDistance');
    }
    this.minDistance = minDistance;
    this.maxDistance = maxDistance;
    this.minPolar = options.minPolar ?? 0.12;
    this.maxPolar = options.maxPolar ?? Math.PI - 0.12;
    this.fov = fov;
    this.target.set(...target);
    this.goalAzimuth = this.azimuth = azimuth;
    this.goalPolar = this.polar = MathUtils.clamp(polar, this.minPolar, this.maxPolar);
    this.goalDistance = this.distance = MathUtils.clamp(distance, minDistance, maxDistance);
    this.camera.near = minDistance / 50;
    this.camera.far = maxDistance * 20;
    this.setAspect(this.camera.aspect);
    this.enabled = false; // suelta los dedos que hubiera
    this.enabled = true;
    this.place();
  }

  /** Qué está haciendo la mano. La cuadrícula lo usa para no pelear con la cámara. */
  get gesture(): Gesture {
    return this.state;
  }

  /** Apágala mientras se arrastra un cuerpo del laboratorio. */
  get enabled(): boolean {
    return this.active;
  }
  set enabled(value: boolean) {
    this.active = value;
    if (!value) {
      this.fingers.clear();
      this.state = 'idle';
    }
  }

  /** Gira, en radianes. */
  rotate(azimuth: number, polar: number): void {
    this.goalAzimuth += azimuth;
    this.goalPolar = MathUtils.clamp(this.goalPolar + polar, this.minPolar, this.maxPolar);
  }

  /** Multiplica la distancia: menos de 1 acerca, más de 1 aleja. */
  zoom(factor: number): void {
    this.goalDistance = MathUtils.clamp(
      this.goalDistance * factor,
      this.minDistance,
      this.maxDistance,
    );
  }

  setAspect(aspect: number): void {
    // La apertura es la del lado corto: en un teléfono de pie la escena no se sale por los lados.
    const half = Math.tan(MathUtils.degToRad(this.fov) / 2);
    this.camera.fov = MathUtils.radToDeg(2 * Math.atan(half / Math.min(1, aspect)));
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    const k = this.immediate ? 1 : 1 - Math.exp(-EASE * dt);
    this.azimuth += (this.goalAzimuth - this.azimuth) * k;
    this.polar += (this.goalPolar - this.polar) * k;
    this.distance += (this.goalDistance - this.distance) * k;
    this.place();
  }

  /** Escucha gestos en `element`. Con teclado, el elemento necesita `tabindex`. */
  attach(element: HTMLElement): void {
    this.detach();
    this.element = element;
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    element.style.touchAction = 'none'; // si no, el navegador se queda con el gesto
    element.addEventListener('pointerdown', this.onDown, { signal });
    element.addEventListener('pointermove', this.onMove, { signal });
    element.addEventListener('pointerup', this.onUp, { signal });
    element.addEventListener('pointercancel', this.onUp, { signal });
    element.addEventListener('lostpointercapture', this.onUp, { signal });
    element.addEventListener('wheel', this.onWheel, { signal, passive: false });
    element.addEventListener('keydown', this.onKey, { signal });
  }

  detach(): void {
    this.listeners?.abort();
    this.listeners = undefined;
    this.element = undefined;
    this.fingers.clear();
    this.state = 'idle';
  }

  private place(): void {
    const ring = Math.sin(this.polar) * this.distance;
    this.camera.position.set(
      this.target.x + ring * Math.sin(this.azimuth),
      this.target.y + Math.cos(this.polar) * this.distance,
      this.target.z + ring * Math.cos(this.azimuth),
    );
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }

  private readonly onDown = (event: PointerEvent): void => {
    if (!this.active || event.button !== 0 || this.fingers.size === 2) return;
    this.element?.setPointerCapture(event.pointerId);
    this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.press = { x: event.clientX, y: event.clientY };
    this.state = this.fingers.size === 2 ? 'pinch' : 'press';
  };

  private readonly onMove = (event: PointerEvent): void => {
    const finger = this.fingers.get(event.pointerId);
    if (!finger || !this.element) return;
    const spread = this.spread();
    const dx = event.clientX - finger.x;
    const dy = event.clientY - finger.y;
    if (this.state === 'press') {
      if (Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) < TAP_SLOP) return;
      this.state = 'rotate';
    }
    finger.x = event.clientX;
    finger.y = event.clientY;
    if (this.state === 'pinch') {
      const now = this.spread();
      if (spread > 0 && now > 0) this.zoom(spread / now);
    } else {
      const scale = TURN / Math.max(1, this.element.clientHeight);
      this.rotate(-dx * scale, -dy * scale);
    }
  };

  private readonly onUp = (event: PointerEvent): void => {
    if (!this.fingers.delete(event.pointerId)) return;
    // Al soltar un dedo del pellizco, el otro sigue girando sin dar un salto : )
    this.state = this.fingers.size === 1 ? 'rotate' : 'idle';
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (!this.active) return;
    event.preventDefault();
    // Unos navegadores miden en líneas o páginas; el pellizco de panel llega con Ctrl.
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    const delta = MathUtils.clamp(event.deltaY * unit, -200, 200);
    this.zoom(Math.exp(delta * (event.ctrlKey ? 0.01 : 0.0012)));
  };

  private readonly onKey = (event: KeyboardEvent): void => {
    if (!this.active || event.ctrlKey || event.metaKey || event.altKey) return;
    const step = 0.16;
    if (event.key === 'ArrowLeft') this.rotate(-step, 0);
    else if (event.key === 'ArrowRight') this.rotate(step, 0);
    else if (event.key === 'ArrowUp') this.rotate(0, -step);
    else if (event.key === 'ArrowDown') this.rotate(0, step);
    else if (event.key === '+' || event.key === '=') this.zoom(0.88);
    else if (event.key === '-') this.zoom(1 / 0.88);
    else return;
    event.preventDefault();
  };

  /** Separación entre los dos dedos, en píxeles. 0 si no hay dos. */
  private spread(): number {
    if (this.fingers.size !== 2) return 0;
    const [a, b] = this.fingers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}
