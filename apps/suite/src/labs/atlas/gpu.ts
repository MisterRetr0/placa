/**
 * El mapa en WebGPU: un péndulo doble entero por píxel, un hilo por péndulo :D
 *
 * Son las cuentas de `DoublePendulumField` con números de 32 bits. Ningún estado vuelve al
 * procesador: se integra en un búfer y se pinta en un cuadro que Three.js usa como textura.
 *
 * WGSL solo promete un seno con error de 2⁻¹¹, y cada gráfica trae el suyo. Aquí el seno es un
 * polinomio propio, con error cercano al redondeo: la energía se conserva igual en todas :o
 *
 * Límite: a los 10 s la mitad de los péndulos de una zona caótica ya va por otro lado que en la
 * CPU. Es el redondeo de 32 bits, no un error: la CPU redondeada igual se separa lo mismo.
 * `scripts/compare-atlas.mjs` lo mide.
 */
import { WHOLE_MAP, type AngleWindow } from '@placa/physics';
import {
  BUFFER_USAGE,
  ComputePicture,
  MAP_READ,
  PICTURE_FORMAT,
  SHADER_STAGE,
} from '@placa/render';
import { LAMP, RELIEF, type Atlas } from './field.js';
import type { FieldPlan } from './rules.js';

const WORKGROUP = 64;
/** Bytes de un péndulo: dos ángulos y dos velocidades. */
const STATE = 16;
const GRAVITY = 9.81; // m/s²
const ROD = 0.5; // m

const COMMON = /* wgsl */ `
struct Params {
  center: vec2f,
  span: f32,
  dt: f32,
  oldCenter: vec2f,
  oldSpan: f32,
  follow: f32,
  side: u32,
  oldSide: u32,
  steps: u32,
}
const TAU = 6.283185307179586;
@group(0) @binding(0) var<uniform> params: Params;
`;

const COMPUTE = /* wgsl */ `
${COMMON}
const G = ${GRAVITY};
const L = ${ROD};
@group(0) @binding(1) var<storage, read_write> pendulums: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> light: array<f32>;
@group(0) @binding(3) var<storage, read> oldLight: array<f32>;

// Seno (x, y) y coseno (z, w) de dos ángulos de hasta unas pocas vueltas.
fn turn(angle: vec2f) -> vec4f {
  let quarter = round(angle * 0.6366197723675814);
  // π/2 en dos partes: la resta no pierde cifras.
  let r = (angle - quarter * 1.5707963705062866) + quarter * 4.371139000186241e-8;
  let z = r * r;
  let s = r + r * z * (-0.16666654611 + z * (0.0083321608736 - z * 0.00019515295891));
  let c = 1.0 - 0.5 * z + z * z * (0.041666645683 + z * (-0.0013887316255 + z * 2.443315711809e-5));
  let q = vec2i(quarter);
  let swap = (q & vec2i(1)) == vec2i(1);
  let sine = select(s, c, swap);
  let cosine = select(c, s, swap);
  return vec4f(
    select(sine, -sine, (q & vec2i(2)) == vec2i(2)),
    select(cosine, -cosine, ((q + 1) & vec2i(2)) == vec2i(2)),
  );
}

fn rate(p: vec4f) -> vec4f {
  let t = turn(p.xy);
  let sd = t.x * t.w - t.z * t.y;
  let cd = t.z * t.w + t.x * t.y;
  let w = p.zw * p.zw;
  let pull = vec2f(
    -G * (3.0 * t.x + sd * t.w - cd * t.y) - 2.0 * sd * L * (w.y + w.x * cd),
    2.0 * sd * (2.0 * w.x * L + 2.0 * G * t.z + w.y * L * cd),
  );
  return vec4f(p.zw, pull / (L * (4.0 - 2.0 * cd * cd)));
}

fn wrap(angle: vec2f) -> vec2f { return angle - TAU * round(angle / TAU); }

fn glow(p: vec4f) -> f32 {
  let t = turn(p.xy);
  return 0.5 + 0.25 * (t.x + t.y);
}

@compute @workgroup_size(${WORKGROUP})
fn swing(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.side) { return; }
  let i = id.y * params.side + id.x;
  var p = pendulums[i];
  let h = params.dt;
  for (var n = 0u; n < params.steps; n++) {
    let k1 = rate(p);
    let k2 = rate(p + 0.5 * h * k1);
    let k3 = rate(p + 0.5 * h * k2);
    let k4 = rate(p + h * k3);
    p += (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
    p = vec4f(wrap(p.xy), p.zw);
  }
  pendulums[i] = p;
  light[i] = mix(light[i], glow(p), params.follow);
}

// Los suelta y les deja la luz que había en ese lugar del mapa, aunque la ventana sea otra.
@compute @workgroup_size(${WORKGROUP})
fn release(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.side) { return; }
  let i = id.y * params.side + id.x;
  let offset = ((vec2f(id.xy) + 0.5) / f32(params.side) - 0.5) * params.span;
  let p = vec4f(wrap(params.center + offset), 0.0, 0.0);
  pendulums[i] = p;
  if (params.oldSide == 0u) {
    light[i] = glow(p);
    return;
  }
  let at = (wrap(params.center - params.oldCenter) + offset) / params.oldSpan + 0.5;
  let cell = vec2u(clamp(at, vec2f(0.0), vec2f(0.99999)) * f32(params.oldSide));
  light[i] = oldLight[cell.y * params.oldSide + cell.x];
}
`;

const DRAW = /* wgsl */ `
${COMMON}
@group(0) @binding(1) var<storage, read> light: array<f32>;

@vertex
fn cover(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn paint(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let side = i32(params.side);
  let p = vec2i(at.xy);
  let low = max(p - 1, vec2i(0));
  let high = min(p + 1, vec2i(side - 1));
  let row = p.y * side;
  let slope = vec2f(
    light[row + high.x] - light[row + low.x],
    light[high.y * side + p.x] - light[low.y * side + p.x],
  ) * f32(side) * 0.5;
  let tilt = dot(slope, vec2f(${LAMP[0]}, ${LAMP[1]})) * ${RELIEF};
  return vec4f(light[row + p.x], 0.5 + 0.5 * tilt / (1.0 + abs(tilt)), 0.0, 1.0);
}
`;

/** Bytes de los parámetros, con el relleno que pide WGSL. */
const PARAMS = 48;

export function createGpuAtlas(
  device: GPUDevice,
  firstPlan: FieldPlan,
  firstWindow: AngleWindow = WHOLE_MAP,
): Atlas {
  const { STORAGE, UNIFORM, COPY_DST, COPY_SRC, MAP_READ: READ } = BUFFER_USAGE;
  let plan = firstPlan;
  let window = firstWindow;
  let pending = 0;

  const compute = device.createShaderModule({ code: COMPUTE });
  const draw = device.createShaderModule({ code: DRAW });
  const layout = device.createBindGroupLayout({
    entries: (['uniform', 'storage', 'storage', 'read-only-storage'] as const).map(
      (type, binding) => ({ binding, visibility: SHADER_STAGE.COMPUTE, buffer: { type } }),
    ),
  });
  const viewLayout = device.createBindGroupLayout({
    entries: (['uniform', 'read-only-storage'] as const).map((type, binding) => ({
      binding,
      visibility: SHADER_STAGE.FRAGMENT,
      buffer: { type },
    })),
  });
  const pipeline = (entryPoint: string): GPUComputePipeline =>
    device.createComputePipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      compute: { module: compute, entryPoint },
    });
  const swinging = pipeline('swing');
  const releasing = pipeline('release');
  const painting = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [viewLayout] }),
    vertex: { module: draw, entryPoint: 'cover' },
    fragment: { module: draw, entryPoint: 'paint', targets: [{ format: PICTURE_FORMAT }] },
  });

  const uniforms = device.createBuffer({ size: PARAMS, usage: UNIFORM | COPY_DST });
  const words = new ArrayBuffer(PARAMS);
  const floats = new Float32Array(words);
  const integers = new Uint32Array(words);
  /** Las órdenes se envían enseguida, así que un solo búfer de parámetros basta. */
  function configure(steps: number, follow: number, old = window, oldSide = 0): void {
    floats.set([window.a, window.b, window.span, plan.dt, old.a, old.b, old.span, follow]);
    integers.set([plan.side, oldSide, steps], 8);
    device.queue.writeBuffer(uniforms, 0, words);
  }

  const storage = (bytes: number): GPUBuffer =>
    device.createBuffer({ size: bytes, usage: STORAGE | COPY_SRC });
  /** Para cuando no hay luz vieja que copiar. */
  const nothing = storage(4);
  const bind = (state: GPUBuffer, light: GPUBuffer, old: GPUBuffer): GPUBindGroup =>
    device.createBindGroup({
      layout,
      entries: [uniforms, state, light, old].map((buffer, binding) => ({
        binding,
        resource: { buffer },
      })),
    });

  function dispatch(encoder: GPUCommandEncoder, step: GPUComputePipeline, group: GPUBindGroup) {
    const pass = encoder.beginComputePass();
    pass.setPipeline(step);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(Math.ceil(plan.side / WORKGROUP), plan.side);
    pass.end();
  }

  let state!: GPUBuffer;
  let light: GPUBuffer | undefined;
  let group!: GPUBindGroup;
  let viewGroup!: GPUBindGroup;
  let picture!: ComputePicture;

  /** Suelta el mapa con el plan y la ventana de ahora, y hereda la luz de antes. */
  function begin(old?: { side: number; window: AngleWindow }): void {
    const count = plan.side * plan.side;
    if (old?.side !== plan.side) {
      if (old) state.destroy();
      state = storage(count * STATE);
      const next = new ComputePicture(device, plan.side, plan.side);
      if (old) picture.dispose();
      picture = next;
    }
    const before = light;
    light = storage(count * 4);
    configure(0, 1, old?.window, old?.side);
    const encoder = device.createCommandEncoder();
    dispatch(encoder, releasing, bind(state, light, before ?? nothing));
    device.queue.submit([encoder.finish()]);
    before?.destroy();
    group = bind(state, light, nothing);
    viewGroup = device.createBindGroup({
      layout: viewLayout,
      entries: [uniforms, light].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    pending = 0;
  }
  begin();

  return {
    backend: 'webgpu',
    get plan() {
      return plan;
    },
    get texture() {
      return picture.texture;
    },
    release(next) {
      const old = { side: plan.side, window };
      window = next;
      begin(old);
    },
    resize(next) {
      const old = { side: plan.side, window };
      plan = next;
      begin(old);
    },
    step(steps) {
      pending += steps;
    },
    draw(follow) {
      configure(pending, follow);
      const encoder = device.createCommandEncoder();
      if (pending > 0 || follow > 0) dispatch(encoder, swinging, group);
      pending = 0;
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: picture.target(), loadOp: 'clear', storeOp: 'store' }],
      });
      pass.setPipeline(painting);
      pass.setBindGroup(0, viewGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    async read() {
      const { size } = state;
      const landing = device.createBuffer({ size, usage: READ | COPY_DST });
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(state, 0, landing, 0, size);
      device.queue.submit([encoder.finish()]);
      await landing.mapAsync(MAP_READ);
      const copy = new Float32Array(landing.getMappedRange()).slice();
      landing.destroy();
      return copy;
    },
    dispose() {
      // Los búferes se van con el dispositivo, que suelta quien lo abrió.
      picture.dispose();
    },
  };
}
