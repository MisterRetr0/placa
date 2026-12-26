# @placa/render

Lo que se ve en la suite: un escenario Three.js con cuerpos de interior radiográfico, estelas, polvo en órbita, placas de color, cámara orbital y un fondo de cuadrícula que se hunde bajo los cuerpos.

Los cuerpos, las estelas, las partículas y las placas necesitan un navegador con WebGL; el cálculo en la gráfica, uno con WebGPU. La cuadrícula (`SpringGrid`), los niveles de calidad y el piloto automático son datos y cuentas: corren en Node.

## Uso mínimo

```ts
import { createStage } from '@placa/render';
import { SphereGeometry } from 'three';

const stage = createStage({ canvas: document.querySelector('canvas') as HTMLCanvasElement });
const cell = stage.createBody({ geometry: new SphereGeometry(0.5, 48, 32) });
stage.add(cell);

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000); // segundos
  last = now;
  cell.position.x = Math.sin(now / 1000);
  stage.update(dt);
  stage.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

El escenario no tiene reloj propio. Quien lo usa llama `update(dt)` y `render()` en cada cuadro. Si la simulación está en pausa, conviene seguir llamándolos: así la cámara y la cuadrícula siguen respondiendo.

`createStage` acepta `canvas` (obligatorio), `palette`, `reducedMotion`, `orbit`, `maxPixelRatio` (por defecto 2) y `antialias` (por defecto apagado). Sin `reducedMotion`, sigue a `prefers-reduced-motion`.

`render()` también cuida los destellos. Dibuja la escena en un lienzo aparte, cuenta cuántas veces por segundo cambia de luz cada zona y, donde se acerca a tres destellos, limita cuánto puede apartarse de su promedio. El resto de la imagen pasa intacta. Dos límites: no vigila el destello rojo saturado, y en una gráfica que no pueda dibujar en medio flotante no actúa y lo avisa en la consola. No sustituye medir con `scripts/measure-flashes.mjs`.

## Cámara

La cámara orbital (`stage.orbit`) se arrastra, se acerca con la rueda o dos dedos y respeta sus límites. Para pasar de una escena a otra, `setPose` la coloca de golpe, con límites nuevos, y olvida los gestos a medias. Lo que falte vuelve a los valores de fábrica.

```ts
import { createStage } from '@placa/render';

const stage = createStage({ canvas: document.querySelector('canvas') as HTMLCanvasElement });
stage.orbit.setPose({ distance: 13, polar: 1, target: [0, -0.3, 0], minDistance: 9.5 });
```

## Cuerpos

`createBody` devuelve un grupo con una pared, capas interiores y un centro de masa.

```ts
import { createStage } from '@placa/render';
import { SphereGeometry } from 'three';

const stage = createStage({ canvas: document.querySelector('canvas') as HTMLCanvasElement });
const nucleus = stage.createBody({
  geometry: new SphereGeometry(1.15, 64, 40),
  shell: { trabeculae: 1.5 }, // tramas por unidad de longitud; 0 es liso
  layers: [0.66, 0.4], // tamaño de cada capa respecto a la pared
});
stage.add(nucleus);
nucleus.setDye(0.5); // tiñe solo el centro, de 0 a 1
nucleus.setLayers(1); // cuántas capas se ven
```

- `geometry` es tuya: `dispose()` no la libera.
- `core` es el radio del centro de masa, en unidades del cuerpo. Por defecto, un octavo de la medida más angosta. `0` lo quita.
- `layers` por defecto es una sola capa, a 0.62.

## Estelas

Una estela es una cinta que mira a la cámara y se apaga con la edad. Guarda sus puntos en un anillo reservado, así que no crea memoria en cada cuadro.

```ts
import { createStage } from '@placa/render';
import { SphereGeometry } from 'three';

const stage = createStage({ canvas: document.querySelector('canvas') as HTMLCanvasElement });
const body = stage.createBody({ geometry: new SphereGeometry(0.5, 32, 24) });
const trail = stage.createTrail({ seconds: 3.4 });
stage.add(body, trail);

const dt = 1 / 60; // segundos del cuadro
// En cada cuadro, con la posición del cuerpo en coordenadas de la escena:
trail.push(body.position, dt);
```

- `seconds` es cuánto tarda en apagarse. Por defecto 3.
- `points` son los puntos guardados. Por defecto 48 por segundo, entre 16 y 1024.
- `width` (píxeles de CSS, por defecto 5) y `light` (de 0 a 1, por defecto 0.45).
- `setVisibleSeconds(s)` muestra solo una parte de la estela. `restart()` la borra, por ejemplo si el cuerpo salta a otro lugar.

## Partículas

Polvo en órbita: granos que se mueven enteros dentro del sombreador. No guardan nada por grano, así que cambiar su número no pide memoria ni trabajo del procesador.

```ts
import { createStage } from '@placa/render';

const stage = createStage({ canvas: document.querySelector('canvas') as HTMLCanvasElement });
const dust = stage.createParticles({ inner: 1.5, outer: 4.6, count: 10_000 });
stage.add(dust);

dust.grains = 200_000; // cuántos granos se dibujan
let seconds = 0;
seconds += 1 / 60; // avanza en cada cuadro
dust.time = seconds; // segundos de vida de la nube; si no cambia, queda quieta
```

Las órbitas son circulares, con la tercera ley de Kepler, y no hay choques ni atracción entre granos. Es decoración, no una simulación.

## Cálculo en WebGPU

El escenario dibuja con WebGL 2. Para calcular mucho hay una puerta aparte a WebGPU: pinta en un lienzo y Three.js lo usa como textura, sin que los datos vuelvan al procesador.

```ts
import { ComputePicture, openCompute, PICTURE_FORMAT } from '@placa/render';

const compute = await openCompute(); // undefined si aquí no hay WebGPU
if (compute) {
  const { device } = compute;
  compute.onLost(() => console.log('Toca seguir en el procesador'));
  const picture = new ComputePicture(device, 512, 512);
  // En cada cuadro, justo antes de stage.render():
  const encoder = device.createCommandEncoder();
  const view = picture.target();
  encoder
    .beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] })
    .end();
  device.queue.submit([encoder.finish()]);
  console.log(picture.texture, PICTURE_FORMAT); // para un material, y para la tubería
}
```

- Hay que enviar las órdenes en la misma tarea en que dibuja Three.js: el lienzo se vacía después.
- La textura lleva datos, no color, y su primera fila es `v = 0`.
- `onLost` avisa una vez si el dispositivo se pierde o rechaza una orden. Ten siempre una versión en CPU.
- `BUFFER_USAGE`, `SHADER_STAGE` y `MAP_READ` son las banderas de WebGPU, que TypeScript 6 no declara.
- WebGPU y WebGL eligen gráfica por separado. Si caen en distintas, la copia pasa por la memoria del equipo.

## Placas

Una placa son cuatro colores: fondo, cuerpo, tinte y texto.

```ts
import { createStage, PALETTES } from '@placa/render';

const canvas = document.querySelector('canvas') as HTMLCanvasElement;
const stage = createStage({ canvas, palette: PALETTES.histology });
stage.setPalette(PALETTES.fluorescence); // cambia en caliente
stage.setInverted(true); // invierte la placa actual
```

Hay cinco placas en `PALETTES`: `radiography`, `histology`, `fluorescence`, `silver` y `diatom`. Su texto (`text`) sirve para letras sobre el fondo. La propiedad `stage.palette` da la placa que se ve, ya invertida si toca.

## Atractores

Un cuerpo puede hundir la cuadrícula de fondo justo debajo de donde se ve en pantalla.

```ts
import { createStage } from '@placa/render';
import { SphereGeometry, Vector3 } from 'three';

const stage = createStage({ canvas: document.querySelector('canvas') as HTMLCanvasElement });
const nucleus = stage.createBody({ geometry: new SphereGeometry(1.15, 64, 40) });
stage.add(nucleus);

stage.setAttractors([
  { at: nucleus, radius: 1.15, depth: 2.6 }, // un objeto de la escena
  { at: new Vector3(2, 0, 0), radius: 0.46 }, // o un punto que tú mueves
]);
```

- `radius` es el radio del cuerpo, en unidades de la escena.
- `depth` es cuánto hunde, en cuadros. Por defecto 0.8.

La lista se lee en cada cuadro, así que basta con ponerla una vez.

## Cuadrícula (`SpringGrid`)

Una malla de masas unidas a sus vecinas, ancladas al reposo. Es el modelo detrás del fondo de la suite, y no necesita navegador.

```ts
import { SpringGrid } from '@placa/render';

// 49 × 33 nodos, borde incluido: son 48 × 32 celdas
const grid = new SpringGrid(49, 33);
const dt = 1 / 240; // s

for (let i = 0; i < 480; i++) {
  grid.clearForces();
  grid.push(24, 16, 0.5, 4); // hunde 0.5 m en el centro, radio de 4 celdas
  grid.step(dt);
}
console.log(grid.measure()); // { energy, maxHeight }
```

- `push(x, y, depth, radius)` empuja en celdas y en metros. `depth` positiva hunde; negativa, abomba. Se mantiene hasta `clearForces()`.
- `step(dt)` usa Euler semi-implícito. Lanza un error si `dt` supera `maxDt`.
- Las opciones son `mass` (kg, por defecto 1), `stiffness` (N/m, 600), `anchor` (N/m, 40) y `damping` (N·s/m, 4).
- `heights` y `velocities` son los arreglos de cada nodo, fila a fila.

Aproximaciones, también en el encabezado de `spring-grid.ts`: la fuerza es lineal y solo sube y baja la malla. Vale para pendientes pequeñas. Según ese encabezado, con los valores por defecto y `dt` de 1/240 s la energía oscila 1.4 % en un bulto de 3 celdas, y hasta 14 % en las ondas más cortas.

## Calidad y gráfica

La suite elige el nivel de calidad. Las piezas están aquí para que cualquiera las use.

```ts
import {
  createStage,
  AutoQuality,
  FrameMeter,
  QUALITY,
  readGpu,
  type QualityLevel,
} from '@placa/render';

const stage = createStage({ canvas: document.querySelector('canvas') as HTMLCanvasElement });
const gpu = readGpu(stage.renderer.getContext());
const ceiling: QualityLevel = gpu.kind === 'integrated' ? 'high' : 'ultra';
const auto = new AutoQuality('medium', ceiling);
const meter = new FrameMeter();
let last = performance.now();

function measure(now: number): void {
  const stats = meter.push(now - last); // milisegundos desde el cuadro anterior
  last = now;
  const next = stats && auto.observe(stats);
  if (next) stage.setQuality(QUALITY[next]);
  requestAnimationFrame(measure);
}
requestAnimationFrame(measure);
```

- `QUALITY_LEVELS` son `low`, `medium`, `high` y `ultra`, de menor a mayor. `QUALITY_NAMES` añade `auto` y da los nombres en español.
- `QUALITY[nivel]` trae el presupuesto de píxeles (`maxPixelRatio`, `supersample`, `maxPixels`, `minPixelRatio`, `grain`) y lo que cambia la escena: `particles`, `layers` y `trail`. `stage.setQuality` toma el presupuesto; las partículas, capas y estelas las ajusta quien las creó, como hace la suite.
- `AutoQuality` solo mira los cuadros por segundo. Una ventana es lenta si da menos de 55 cuadros por segundo. Baja tras dos ventanas lentas seguidas, o tras una si cae por debajo de 40 cuadros o si acaba de subir. Sube tras cinco ventanas de 58 cuadros o más, seguidas. Si una subida falla, espera más antes de reintentar. `observe` devuelve el nivel nuevo, solo si cambia.
- `FrameMeter` junta intervalos y entrega cuadros por segundo cada segundo, sin el 5 % más lento. Llama a `reset()` al ocultarse la pestaña.
- `readGpu(gl)` dice la gráfica: `kind` es `integrated`, `dedicated` o `unknown`. Mira solo el nombre. Sin la extensión `WEBGL_debug_renderer_info` no hay nombre, y entonces es `unknown`.
- `classifyGpu(renderer)` y `gpuName(renderer)` hacen lo mismo con la cadena de texto.

Chrome en Windows puede ignorar la petición de gráfica dedicada (`powerPreference`). Las medidas de este equipo están en [docs/RENDIMIENTO.md](../../docs/RENDIMIENTO.md).

## Ejemplo

```bash
npm run example:render
```

Muestra un núcleo esponjoso con dos cuerpos en órbita, cada uno con su estela, sobre la cuadrícula. Los botones cambian de placa, invierten los colores y pausan. La fuente está en `packages/render/example/main.ts`.
