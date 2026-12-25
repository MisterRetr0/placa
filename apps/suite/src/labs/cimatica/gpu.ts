/**
 * La arena en WebGPU: la misma regla que `Sand`, un hilo por grano :D
 *
 * Los granos nunca vuelven al procesador. Se mueven en un búfer de la gráfica, se pintan en
 * un cuadro que Three.js usa como textura, y para medir solo baja un histograma de 65 números.
 *
 * Diferencia con la referencia: el azar sale de un hash del número de grano y del paso, no del
 * generador con semilla. Cada grano cae en otro sitio, pero se reparten igual; eso se comprueba
 * con `scripts/compare-cimatica.mjs` : )
 */
import { CROWDING, FLIGHT, LONGEST, REACH, REST, SHORTEST } from '@placa/physics';
import {
  BUFFER_USAGE,
  ComputePicture,
  MAP_READ,
  PICTURE_FORMAT,
  SHADER_STAGE,
} from '@placa/render';
import { BINS, type Grains, type GrainStats } from './grains.js';
import { grainInk, type GrainPlan } from './rules.js';

const WORKGROUP = 64;
/** Bytes de un grano: de dónde salió y dónde cae, dos números cada uno. */
const GRAIN = 16;
/** La amplitud se suma en enteros. Con un millón de granos cabe en 32 bits. */
const FIXED = 2048;

const COMMON = /* wgsl */ `
struct Params {
  size: u32,
  count: u32,
  clock: u32,
  steps: u32,
  seed: u32,
  before: u32,
  drive: f32,
  ink: f32,
  side: f32,
}
const FLIGHT = ${FLIGHT}u;
@group(0) @binding(0) var<uniform> params: Params;
`;

const COMPUTE = /* wgsl */ `
${COMMON}
@group(0) @binding(1) var<storage, read> field: array<f32>;
@group(0) @binding(2) var<storage, read_write> grains: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> tally: array<atomic<u32>, ${BINS + 1}>;
@group(0) @binding(4) var<storage, read> old: array<vec4f>;

// Dos números de 0 a 1 por grano y paso (pcg3d, Jarzynski y Olano 2020).
fn random(i: u32, step: u32) -> vec2f {
  var v = vec3u(i, step, params.seed) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec2f(v.xy) / 4294967296.0;
}

// Igual que ChladniPlate.sample.
fn amplitude(at: vec2f) -> f32 {
  let n = params.size;
  let p = clamp(at, vec2f(0.0), vec2f(1.0)) * f32(n - 1u);
  let cell = min(vec2u(p), vec2u(n - 2u));
  let f = p - vec2f(cell);
  let k = cell.y * n + cell.x;
  return abs(mix(mix(field[k], field[k + 1u], f.x), mix(field[k + n], field[k + n + 1u], f.x), f.y));
}

@compute @workgroup_size(${WORKGROUP})
fn travel(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) { return; }
  let last = params.clock + params.steps;
  // El primer paso, después del último hecho, en que a este grano le toca despegar.
  var step = params.clock + 1u;
  step += (FLIGHT - (step + i) % FLIGHT) % FLIGHT;
  var grain = grains[i];
  for (; step <= last; step += FLIGHT) {
    let start = grain.zw;
    let lift = params.drive * amplitude(start) - ${REST};
    var end = start;
    if (lift > 0.0) {
      end += (random(i, step) - 0.5) * min(${LONGEST}, ${SHORTEST} + ${REACH} * lift);
      end = 1.0 - abs(1.0 - abs(end)); // rebote en las orillas
    }
    grain = vec4f(start, end);
  }
  grains[i] = grain;
}

// Otro número de granos: cada uno junto a uno que ya estaba, sin perder la figura.
@compute @workgroup_size(${WORKGROUP})
fn crowd(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) { return; }
  let near = old[i % params.before].zw + (random(i, params.clock) - 0.5) * ${CROWDING};
  let at = clamp(near, vec2f(0.0), vec2f(1.0));
  grains[i] = vec4f(at, at);
}

@compute @workgroup_size(${WORKGROUP})
fn measure(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) { return; }
  let a = amplitude(grains[i].zw);
  atomicAdd(&tally[min(${BINS - 1}u, u32(a * ${BINS}.0))], 1u);
  atomicAdd(&tally[${BINS}], u32(a * ${FIXED}.0 + 0.5));
}
`;

const DRAW = /* wgsl */ `
${COMMON}
@group(0) @binding(1) var<storage, read> grains: array<vec4f>;
struct Point {
  @builtin(position) at: vec4f,
  @location(0) corner: vec2f,
  @location(1) @interpolate(flat) flying: u32,
}

@vertex
fn place(@builtin(vertex_index) vertex: u32, @builtin(instance_index) i: u32) -> Point {
  let grain = grains[i];
  let flying = any(grain.xy != grain.zw);
  let t = f32((params.clock + i) % FLIGHT) / f32(FLIGHT);
  let at = mix(grain.xy, grain.zw, select(1.0, t, flying));
  let corner = vec2f(f32(vertex & 1u), f32(vertex >> 1u)) * 2.0 - 1.0;
  let spot = (at + corner / params.side) * 2.0 - 1.0;
  return Point(vec4f(spot.x, -spot.y, 0.0, 1.0), corner, u32(flying));
}

// Una pirámide de un píxel de radio: lo mismo que repartirlo entre cuatro píxeles.
@fragment
fn paint(point: Point) -> @location(0) vec4f {
  let tent = max(vec2f(0.0), 1.0 - abs(point.corner));
  let light = params.ink * tent.x * tent.y;
  return select(vec4f(light, 0.0, 0.0, 1.0), vec4f(0.0, light, 0.0, 1.0), point.flying == 1u);
}
`;

const PARAMS = 9;

export interface GpuGrainsOptions {
  readonly device: GPUDevice;
  readonly plan: GrainPlan;
  /** Amplitud de la placa, en una malla cuadrada. */
  readonly field: Float32Array;
  /** Fuerza, de 0 a 1. */
  readonly drive: number;
  readonly rng: () => number;
}

export function createGpuGrains(options: GpuGrainsOptions): Grains {
  const { device, rng } = options;
  const { STORAGE, UNIFORM, COPY_DST, COPY_SRC } = BUFFER_USAGE;
  let { plan, drive } = options;
  let clock = 0;
  let pending = 0;
  let stale = true;
  /** Para el hash. Se saca después de repartir, y así la CPU parte de los mismos granos. */
  let seed = 0;

  const compute = device.createShaderModule({ code: COMPUTE });
  const draw = device.createShaderModule({ code: DRAW });
  const { COMPUTE: C, VERTEX: V, FRAGMENT: F } = SHADER_STAGE;
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform' } },
      { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: C, buffer: { type: 'storage' } },
      { binding: 3, visibility: C, buffer: { type: 'storage' } },
      { binding: 4, visibility: C, buffer: { type: 'read-only-storage' } },
    ],
  });
  const viewLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V | F, buffer: { type: 'uniform' } },
      { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } },
    ],
  });
  const stage = (entryPoint: string): GPUComputePipeline =>
    device.createComputePipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      compute: { module: compute, entryPoint },
    });
  const moving = stage('travel');
  const crowding = stage('crowd');
  const measuring = stage('measure');
  const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
  const painting = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [viewLayout] }),
    vertex: { module: draw, entryPoint: 'place' },
    fragment: {
      module: draw,
      entryPoint: 'paint',
      targets: [{ format: PICTURE_FORMAT, blend: { color: add, alpha: add } }],
    },
    primitive: { topology: 'triangle-strip' },
  });

  const uniforms = device.createBuffer({ size: 48, usage: UNIFORM | COPY_DST });
  const field = device.createBuffer({ size: options.field.byteLength, usage: STORAGE | COPY_DST });
  const tallySize = (BINS + 1) * 4;
  const tally = device.createBuffer({ size: tallySize, usage: STORAGE | COPY_SRC | COPY_DST });
  const landing = device.createBuffer({ size: tallySize, usage: BUFFER_USAGE.MAP_READ | COPY_DST });
  /** Para cuando no hay granos viejos que copiar. */
  const nothing = device.createBuffer({ size: GRAIN, usage: STORAGE });
  const size = Math.round(Math.sqrt(options.field.length));

  const words = new ArrayBuffer(48);
  const integers = new Uint32Array(words, 0, PARAMS);
  const floats = new Float32Array(words, 0, PARAMS);
  /** Las órdenes se envían enseguida, así que un solo búfer de parámetros basta. */
  function configure(steps: number, before = 0): void {
    integers.set([size, plan.count, clock, steps, seed, before]);
    floats.set([drive, grainInk(plan), plan.side], 6);
    device.queue.writeBuffer(uniforms, 0, words);
  }

  /** Granos nuevos, repartidos al azar con el generador del laboratorio. */
  function scattered(count: number): GPUBuffer {
    const buffer = device.createBuffer({
      size: count * GRAIN,
      usage: STORAGE | COPY_DST,
      mappedAtCreation: true,
    });
    const data = new Float32Array(buffer.getMappedRange());
    for (let i = 0; i < data.length; i += 4) {
      data[i] = data[i + 2] = rng();
      data[i + 1] = data[i + 3] = rng();
    }
    buffer.unmap();
    return buffer;
  }

  const bind = (sand: GPUBuffer, old = nothing): GPUBindGroup =>
    device.createBindGroup({
      layout,
      entries: [uniforms, field, sand, tally, old].map((buffer, binding) => ({
        binding,
        resource: { buffer },
      })),
    });
  const bindView = (sand: GPUBuffer): GPUBindGroup =>
    device.createBindGroup({
      layout: viewLayout,
      entries: [uniforms, sand].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
  function dispatch(encoder: GPUCommandEncoder, pipeline: GPUComputePipeline, group: GPUBindGroup) {
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(Math.ceil(plan.count / WORKGROUP));
    pass.end();
  }

  let sand = scattered(plan.count);
  seed = Math.floor(rng() * 2 ** 32);
  let group = bind(sand);
  let viewGroup = bindView(sand);
  let picture = new ComputePicture(device, plan.side, plan.side);
  device.queue.writeBuffer(field, 0, new Float32Array(options.field));

  function use(next: GPUBuffer): void {
    sand.destroy();
    sand = next;
    group = bind(sand);
    viewGroup = bindView(sand);
    stale = true;
  }

  function advance(): void {
    if (pending === 0) return;
    configure(pending);
    const encoder = device.createCommandEncoder();
    dispatch(encoder, moving, group);
    device.queue.submit([encoder.finish()]);
    clock += pending;
    pending = 0;
    stale = true;
  }

  async function read(): Promise<GrainStats> {
    advance();
    const { count } = plan;
    configure(0);
    const encoder = device.createCommandEncoder();
    encoder.clearBuffer(tally);
    dispatch(encoder, measuring, group);
    encoder.copyBufferToBuffer(tally, 0, landing, 0, tallySize);
    device.queue.submit([encoder.finish()]);
    await landing.mapAsync(MAP_READ);
    const found = [...new Uint32Array(landing.getMappedRange())];
    landing.unmap();
    return { amplitude: found[BINS] / FIXED / count, histogram: found.slice(0, BINS) };
  }
  let reading: Promise<GrainStats> | undefined;

  return {
    backend: 'webgpu',
    get count() {
      return plan.count;
    },
    get texture() {
      return picture.texture;
    },
    step(steps) {
      pending += steps;
    },
    setPlate(next, nextDrive) {
      advance(); // lo pedido antes se hace con la placa de antes
      drive = nextDrive;
      device.queue.writeBuffer(field, 0, new Float32Array(next));
    },
    resize(next) {
      advance();
      const before = plan.count;
      if (next.side !== plan.side) {
        picture.dispose();
        picture = new ComputePicture(device, next.side, next.side);
      }
      plan = next;
      stale = true;
      if (next.count === before) return;
      const more = device.createBuffer({ size: next.count * GRAIN, usage: STORAGE | COPY_DST });
      configure(0, before);
      const encoder = device.createCommandEncoder();
      dispatch(encoder, crowding, bind(more, sand));
      device.queue.submit([encoder.finish()]);
      use(more);
    },
    scatter() {
      use(scattered(plan.count));
    },
    draw() {
      advance();
      if (!stale) return;
      stale = false;
      configure(0);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: picture.target(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
        ],
      });
      pass.setPipeline(painting);
      pass.setBindGroup(0, viewGroup);
      pass.draw(4, plan.count);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    measure() {
      reading ??= read().finally(() => (reading = undefined));
      return reading;
    },
    dispose() {
      // Los búferes se van con el dispositivo, que suelta quien lo abrió.
      picture.dispose();
    },
  };
}
