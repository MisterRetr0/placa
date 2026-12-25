/**
 * WebGPU para calcular, junto a la escena de siempre en WebGL 2 : )
 *
 * `openCompute` consigue el dispositivo y avisa si se pierde. `ComputePicture` es un lienzo
 * donde WebGPU pinta y que Three.js usa como textura: el navegador lo copia de una a otra sin
 * que los datos vuelvan al procesador :D
 *
 * Limitación: WebGPU y WebGL eligen gráfica por separado. En un equipo con dos pueden caer en
 * distintas, y entonces esa copia sí pasa por la memoria del equipo :C
 */
import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
} from 'three';

export interface Compute {
  readonly device: GPUDevice;
  /**
   * Avisa una sola vez si el dispositivo deja de servir: lo reinició el sistema, se quedó sin
   * memoria o rechazó una orden. Soltarlo con `dispose()` no cuenta.
   */
  onLost(listener: () => void): void;
  dispose(): void;
}

/** Abre un dispositivo, o devuelve `undefined` si aquí no hay WebGPU de verdad. */
export async function openCompute(): Promise<Compute | undefined> {
  if (typeof navigator === 'undefined' || !('gpu' in navigator)) return undefined;
  let device: GPUDevice;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    // Un adaptador emulado calcula en el procesador: para eso ya está la versión simple.
    if (!adapter || adapter.info.isFallbackAdapter) return undefined;
    device = await adapter.requestDevice();
  } catch {
    return undefined;
  }
  let listener: (() => void) | undefined;
  let over: 'lost' | 'released' | undefined;
  const lose = (): void => {
    if (over) return;
    over = 'lost';
    listener?.();
  };
  void device.lost.then(lose);
  device.addEventListener('uncapturederror', ({ error }) => {
    if (over) return;
    console.warn(`WebGPU falló: ${error.message}`);
    lose();
  });
  return {
    device,
    onLost(next) {
      listener = next;
      if (over === 'lost') next(); // se perdió antes de que alguien escuchara :o
    },
    dispose() {
      over ??= 'released';
      device.destroy();
    },
  };
}

/** Banderas de WebGPU, con los números de la especificación: TypeScript 6 aún no las trae. */
export const BUFFER_USAGE = {
  MAP_READ: 0x1,
  COPY_SRC: 0x4,
  COPY_DST: 0x8,
  UNIFORM: 0x40,
  STORAGE: 0x80,
} as const;
export const SHADER_STAGE = { VERTEX: 0x1, FRAGMENT: 0x2, COMPUTE: 0x4 } as const;
export const MAP_READ = 0x1;

/** Formato en el que pintan las `ComputePicture`. Va en el `targets` de la tubería. */
export const PICTURE_FORMAT: GPUTextureFormat = 'rgba8unorm';

/** Un cuadro que pinta WebGPU y lee Three.js. La primera fila es `v = 0`. */
export class ComputePicture {
  /** Datos, no color: sus valores llegan al sombreador tal cual. */
  readonly texture: CanvasTexture;
  private readonly context: GPUCanvasContext;

  constructor(
    device: GPUDevice,
    readonly width: number,
    readonly height: number,
  ) {
    const canvas = document.createElement('canvas'); // fuera de la página: solo pasa la imagen
    canvas.width = width;
    canvas.height = height;
    // Los tipos de TypeScript 6 todavía no enlazan 'webgpu' con su contexto : )
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!context) throw new Error('Este lienzo no admite WebGPU');
    context.configure({ device, format: PICTURE_FORMAT, alphaMode: 'opaque' });
    this.context = context;
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = NoColorSpace;
    this.texture.flipY = false;
    this.texture.wrapS = this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.magFilter = LinearFilter;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.anisotropy = 4; // casi siempre se mira de lado
  }

  /**
   * Dónde pintar este cuadro. Hay que enviar las órdenes en la misma tarea en que Three.js
   * dibuja: el lienzo se vacía después.
   */
  target(): GPUTextureView {
    this.texture.needsUpdate = true;
    return this.context.getCurrentTexture().createView();
  }

  dispose(): void {
    this.texture.dispose();
    this.context.unconfigure();
  }
}
