/**
 * Qué gráfica está dibujando, según lo que cuenta el navegador : )
 *
 * Aproximación: solo hay un nombre para juzgar. Ante la duda se dice `unknown`, que
 * es mejor que avisar de algo que no es :C
 */
export type GpuKind = 'integrated' | 'dedicated' | 'unknown';

export interface Gpu {
  /** La cadena completa, o vacía si el navegador no la da. */
  readonly renderer: string;
  /** El modelo, legible. */
  readonly name: string;
  readonly kind: GpuKind;
}

/** De `ANGLE (Intel, Intel(R) UHD Graphics (0x46A3) Direct3D11 …, D3D11)` saca el modelo. */
export function gpuName(renderer: string): string {
  const angle = /^ANGLE \([^,]*, (.*), [^,]*\)$/.exec(renderer.trim());
  return (angle?.[1] ?? renderer)
    .replace(/^ANGLE Metal Renderer: /, '')
    .replace(/ (Direct3D|vs_\d|OpenGL).*$/, '')
    .replace(/ \(0x[0-9a-f]+\)/i, '')
    .replace(/\/PCIe\/SSE2$/, '')
    .trim();
}

export function classifyGpu(renderer: string): GpuKind {
  const name = gpuName(renderer).replace(/\((R|TM)\)/gi, '');
  // Dibujo por software: no es ninguna gráfica.
  if (/swiftshader|llvmpipe|basic render|software/i.test(renderer)) return 'unknown';
  if (/nvidia|geforce|quadro/i.test(name)) {
    return /geforce|quadro|\b(RTX|GTX)\b/i.test(name) ? 'dedicated' : 'unknown';
  }
  if (/intel/i.test(name)) {
    if (/\bArc\b.*\b[AB]\d{3}M?\b/i.test(name)) return 'dedicated';
    return /\b(U?HD|Iris)\b/i.test(name) ? 'integrated' : 'unknown';
  }
  if (/radeon|\bamd\b/i.test(name)) {
    // Las integradas de AMD se llaman «… Graphics»; las de tarjeta, «RX 6700 XT» y parecidas.
    if (/Graphics$/i.test(name)) return 'integrated';
    return /\bRX ?\d{3,4}\b/i.test(name) ? 'dedicated' : 'unknown';
  }
  return /\bApple\b.*\b(M\d|GPU)\b/i.test(name) ? 'integrated' : 'unknown';
}

/** Lee la gráfica de un contexto. Sin la extensión de depuración usa lo que haya. */
export function readGpu(gl: WebGLRenderingContext | WebGL2RenderingContext): Gpu {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const raw: unknown = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  const renderer = typeof raw === 'string' && !/^webkit webgl$/i.test(raw) ? raw : '';
  return {
    renderer,
    name: gpuName(renderer) || 'El navegador no dice cuál',
    kind: classifyGpu(renderer),
  };
}
