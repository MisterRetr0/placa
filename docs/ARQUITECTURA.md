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

Con eso un modelo ya se puede barrer con `sweep`. `DoublePendulum`, `LifNetwork`, `Kuramoto`, `SpringGrid` y el frasco de la suite (`Vessel`) ya lo cumplen. Los demás tienen `step` con parámetros propios y se adaptan en la fase 2, al construir su laboratorio.

## El contrato de un laboratorio

Se implementa en la fase 2. Un laboratorio describe sus mandos y crea una instancia; el núcleo dibuja los mandos y llama a la instancia.

```ts
interface LabDefinition {
  id: string;
  name: string;
  blurb: string;
  params: readonly Param[]; // mandos: rango, unidad, posiciones
  actions?: readonly Action[]; // botones
  camera: CameraPose;
  create(ctx: LabContext): LabInstance;
}

interface LabInstance {
  update(dt: number): void;
  readouts(): Readout[]; // medidas en vivo
  onParam?(id: string): void;
  onTap?(ray: Ray): void;
  attractors?(): Vec3[]; // cuerpos que hunden la cuadrícula
}
```

## Hacer tu propio simulador

1. Escribe el modelo: una clase con `step` y `measure`, sin nada del navegador.
2. Pruébalo contra algo que sepas: una fórmula, una energía que se conserva, un caso límite.
3. Explóralo con `sweep` y mira el CSV.
4. Si quieres verlo, envuélvelo en un laboratorio.

## Tiempo

`FixedStepper` separa el reloj de la pantalla del reloj de la física. Pasos en uso:

| Modelo         | Paso               | Método                              |
| -------------- | ------------------ | ----------------------------------- |
| Péndulos       | 1/240 s            | Runge-Kutta 4                       |
| Péndulo doble  | 1/2000 s           | Runge-Kutta 4                       |
| Carro          | 1/480 s            | Euler semi-implícito                |
| Criaturas      | 1/240 s            | Euler semi-implícito                |
| Cuadrícula     | 1/240 s            | Euler semi-implícito                |
| Frasco         | 1/240 s            | Verlet de velocidad                 |
| Schrödinger 2D | 0.2 (adimensional) | Visscher, estable si dt < 2/(4 + V) |
| Neuronas LIF   | 1/10000 s o menos  | Solución exacta entre disparos      |

## Cómputo pesado

Orden en que se busca velocidad, y solo después de medir:

1. Arreglos tipados y cero memoria nueva dentro del bucle.
2. Hilos: experimentos independientes en paralelo.
3. WebGPU: campos y partículas, donde cada celda hace lo mismo.
4. WASM: contactos y cuerpos rígidos, con un motor ya probado.

Una versión rápida siempre se compara con la versión simple, que se queda en el repo como referencia.
