# Arquitectura

La regla que sostiene todo: **los modelos no saben que alguien los mira**. Por eso el mismo péndulo sirve para una escena, una prueba y un barrido de mil variantes.

```mermaid
flowchart TB
  subgraph Modelos [Modelos: corren en cualquier parte]
    core[core]
    physics[physics] --> core
    agents[agents] --> core
    neuro[neuro] --> core
  end
  subgraph Sentidos [Sentidos: solo navegador]
    render[render] --> core
    sound[sound]
    controls[controls]
  end
  runner[lab-runner: barridos en paralelo] --> Modelos
  suite[apps/suite: laboratorios] --> Modelos
  suite --> Sentidos
```

`render`, `sound`, `controls` y `apps/suite` ya existen. `lab-runner` sigue siendo trabajo futuro.

## El contrato de un modelo

```ts
interface Simulation {
  step(dt: number): void;
  measure(): Record<string, number>;
}
```

Con eso un modelo ya se puede barrer con `sweep`. `DoublePendulum`, `LifNetwork`, `Kuramoto`, `SpringGrid`, `PendulumArray`, `Cymatics`, `DoublePendulumField` y el frasco de la suite (`Vessel`) ya lo cumplen. Los demás tienen `step` con parámetros propios y se adaptan en la fase 2, al construir su laboratorio.

## El contrato de un laboratorio

Vive en `apps/suite/src/lab.ts`, en la app, porque une `render` y `sound`. Un laboratorio describe sus mandos con datos y crea una instancia. El núcleo dibuja los mandos, lleva el tiempo, la pausa, la placa y la calidad, y llama a la instancia. No nombra ningún laboratorio.

```ts
interface LabDefinition {
  id: string; // va en la URL: #frasco
  name: string;
  order: number; // lugar en el selector
  blurb: string; // frase visible
  description: string; // qué se ve, para quien no mira el lienzo
  params: readonly Param[]; // perillas, interruptores y elecciones
  actions?: readonly Action[]; // botones
  camera: CameraPose;
  create(ctx: LabContext): LabInstance | Promise<LabInstance>;
}

interface LabInstance {
  update(dt: number): void; // segundos simulados; no se llama en pausa
  readouts(): readonly Gauge[]; // medidas en vivo
  onParam?(id: string, value: ParamValue): void;
  onAction?(id: string): void;
  onTap?(ray: Ray): void; // un toque que no fue arrastre
  attractors?(): readonly Attractor[]; // cuerpos que hunden la cuadrícula
  draw?(): void; // cada cuadro, también en pausa
  onQuality?(settings: QualitySettings, level: QualityLevel): void;
  stats?(): Readonly<Record<string, number>>; // para window.placa()
  dispose(): void;
}
```

`LabContext` trae:

- `stage`: la parte del escenario que un laboratorio puede tocar.
- `sound`: golpes y voces.
- `rng`: azar con semilla.
- `values`: el valor de cada parámetro. Son los de la persona si ya estuvo en ese laboratorio.
- `flash()`: pide permiso para un destello. Hay un solo límite para toda la suite, medido con el reloj real.
- `setParam(id, valor)`: mueve un mando desde la escena, por ejemplo al tocarla. La perilla gira y el valor llega a `onParam` como si la hubiera movido la persona.
- `compute()`: un dispositivo de WebGPU, o nada si no hay o si la URL pide `?backend=cpu`. Quien lo use lleva su versión en CPU, vuelve a ella si `onLost` avisa y lo suelta con `dispose()`.
- `signal`: se aborta si la persona cambia de laboratorio.

### Añadir un laboratorio

Crea `apps/suite/src/labs/<nombre>/index.ts` con un `export default` de tipo `LabDefinition`. No hay que tocar nada más: `labs.ts` descubre las carpetas y `catalog.ts` revisa y ordena las definiciones. `labs/frasco/` sirve de ejemplo.

- El `index.ts` se carga al abrir la suite, así que debe ser ligero. El WASM, los sombreadores de cómputo o el código grande se piden con `import()` dentro de `create`, que puede ser `async`.
- Si `create` espera algo, revisa `signal.aborted` después y agrega a la escena solo al final. Si falla, libera lo que alcanzó a crear.
- `create` deja la escena ya en movimiento, sin golpes de sonido por el calentamiento.
- `dispose` libera cuerpos, estelas, geometrías y materiales, detiene las voces y quita los escuchas propios.
- El núcleo no llama `update` en pausa: lo que un mando deba cambiar a la vista se hace en `onParam`.
- `onTap` necesita puntero. Lo que se hace tocando debe poder hacerse también con un botón.

## Hacer tu propio simulador

1. Escribe el modelo: una clase con `step` y `measure`, sin nada del navegador.
2. Pruébalo contra algo que sepas: una fórmula, una energía que se conserva, un caso límite.
3. Explóralo con `sweep` y mira el CSV.
4. Si quieres verlo, envuélvelo en un laboratorio: una carpeta en `apps/suite/src/labs/`.

## Tiempo

`FixedStepper` separa el reloj de la pantalla del reloj de la física. Pasos en uso:

| Modelo         | Paso               | Método                              |
| -------------- | ------------------ | ----------------------------------- |
| Péndulos       | 1/240 s            | Runge-Kutta 4                       |
| Péndulo doble  | 1/2000 s           | Runge-Kutta 4                       |
| Mapa del Atlas | 1/240 s; CPU 1/120 | Runge-Kutta 4                       |
| Carro          | 1/480 s            | Euler semi-implícito                |
| Criaturas      | 1/240 s            | Euler semi-implícito                |
| Cuadrícula     | 1/240 s            | Euler semi-implícito                |
| Frasco         | 1/240 s            | Verlet de velocidad                 |
| Cuerpos        | 1/120 s            | Impulsos (Rapier)                   |
| Arena          | 1/120 s            | Paseo al azar, un vuelo cada 12     |
| Schrödinger 2D | 0.2 (adimensional) | Visscher, estable si dt < 2/(4 + V) |
| Neuronas LIF   | 1/10000 s o menos  | Solución exacta entre disparos      |

## Cómputo pesado

Orden en que se busca velocidad, y solo después de medir:

1. Arreglos tipados y cero memoria nueva dentro del bucle.
2. Hilos: experimentos independientes en paralelo.
3. WebGPU: campos y partículas, donde cada celda hace lo mismo.
4. WASM: contactos y cuerpos rígidos, con un motor ya probado.

Una versión rápida siempre se compara con la versión simple, que se queda en el repo como referencia. La arena de Cimática lo hace así: `Sand` es la referencia, `labs/cimatica/gpu.ts` la rápida, y `node scripts/compare-cimatica.mjs` dice si se reparten igual. El mapa del Atlas también: `DoublePendulumField` es la referencia y el respaldo, y `node scripts/compare-atlas.mjs` compara péndulo a péndulo mientras se puede y después el reparto.
