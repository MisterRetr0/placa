# @placa/neuro

Neuronas de disparo, plasticidad STDP y ritmos acoplados. Corre en Node: no dibuja, no suena y solo depende de `@placa/core`.

```ts
import { LifNetwork, Stdp, TriggerInput } from '@placa/neuro';

const net = new LifNetwork(2);
net.weights[1 * 2 + 0] = 2; // de la 0 a la 1, en mV
const stdp = new Stdp(net, 5); // después de conectar; tope de 5 mV
const input = new TriggerInput(net, 20); // fuerza 1 = 20 mV
input.connect('péndulo 7', [0]);

const dt = 0.001; // s
input.receive({ source: 'péndulo 7', time: 0, strength: 1 });
for (let i = 0; i < 100; i++) {
  net.step(dt);
  stdp.step(dt);
  for (let k = 0; k < net.firedCount; k++) console.log(net.fired[k], net.time);
}
```

## Modelo, evidencia y metáfora

- **Modelo:** las ecuaciones de abajo, cada una con su prueba.
- **Evidencia:** en neuronas de hipocampo de rata en cultivo, [Bi y Poo (1998)](https://doi.org/10.1523/JNEUROSCI.18-24-10464.1998) midieron que el orden de los disparos, dentro de una ventana de pocos milisegundos, decide si una sinapsis se fortalece o se debilita. Otras sinapsis siguen otras reglas.
- **Metáfora:** que un péndulo "toque" una neurona, o que unas luciérnagas parezcan un cerebro. Es un juego de conexiones y no describe lo que siente una persona ni sirve para tratar nada.

Más en [docs/NEURO.md](../../docs/NEURO.md).

## `LifNetwork`

`τ dV/dt = -(V - V_reposo) + R·I`, con disparo al llegar al umbral.

| Miembro               | Qué es                                                           | Unidad |
| --------------------- | ---------------------------------------------------------------- | ------ |
| `voltage`             | Voltaje de cada neurona                                          | mV     |
| `drive`               | Entrada constante R·I                                            | mV     |
| `weights`             | `weights[destino * n + origen]`: salto por disparo               | mV     |
| `inject(i, salto)`    | Golpe de fuera, entra en el próximo paso                         | mV     |
| `fired`, `firedCount` | Quiénes dispararon en el último paso; el resto del arreglo es -1 |        |
| `lastSpike`           | Hora del último disparo, `-Infinity` si no hubo                  | s      |
| `measure().rate`      | Disparos por neurona y segundo                                   | Hz     |

`fired` se reescribe en cada paso: para no perder notas, léelo después de cada `step`. Para la luz basta `lastSpike`, una vez por cuadro.

Los disparos caen en pasos enteros, así que la frecuencia sale algo baja. Frente a la fórmula exacta `lifRate`, en 20 s simulados:

| Entrada | Exacta   | dt = 1 ms | dt = 0.5 ms | dt = 0.1 ms |
| ------- | -------- | --------- | ----------- | ----------- |
| 18 mV   | 26.43 Hz | -0.5 %    | -0.5 %      | -0.3 %      |
| 25 mV   | 49.20 Hz | -3.2 %    | -0.9 %      | -0.4 %      |
| 40 mV   | 87.72 Hz | -5.0 %    | -0.9 %      | -0.9 %      |

## `Stdp`

Con Δt = t_destino - t_origen:

```text
Δw/w_máx = +A₊·e^(-Δt/τ₊)   si Δt > 0
Δw/w_máx = -A₋·e^(+Δt/τ₋)   si Δt ≤ 0
```

`STDP_DEFAULTS` usa A₊ = 0.005, A₋ = 1.05·A₊ y τ₊ = τ₋ = 20 ms, de [Song, Miller y Abbott (2000)](https://doi.org/10.1038/78829). `stdpWindow(Δt)` da la curva, por si quieres dibujarla.

- Entre -100 y 100 ms, dos neuronas simuladas siguen la curva con un error máximo de 2.9e-8, frente a un pico de 5e-3.
- Con cuatro trenes al azar, la suma de todos los pares coincide con el cálculo directo con un error de 9.3e-8.

Aprenden las conexiones con peso positivo al crear `Stdp`; las inhibidoras y las ausentes no cambian. Para elegir otras, edita `plastic`. Los pesos quedan entre 0 y el tope.

## `TriggerInput`

Recibe el contrato `Trigger` de `@placa/core` y da un golpe de `gain · strength` mV. Una fuente sin `connect` llega siempre a la misma neurona, elegida por su nombre. La fuerza se recorta entre 0 y 1.

Con los valores por defecto hacen falta 15 mV para disparar desde el reposo. Dos golpes de 10 mV disparan si llegan a menos de 13.86 ms uno del otro, igual que en la solución exacta.

El golpe entra en el siguiente paso de la red; `time` no se usa para programarlo.

## `Kuramoto`

`dθᵢ/dt = ωᵢ + K·r·sin(ψ - θᵢ)`

| Miembro               | Qué es                                             | Unidad |
| --------------------- | -------------------------------------------------- | ------ |
| `phase`               | Fase de cada unidad, entre 0 y 2π                  | rad    |
| `frequency`           | Ritmo propio                                       | rad/s  |
| `coupling`            | Acoplamiento K; se puede cambiar en marcha         | rad/s  |
| `order`               | Coherencia r, de 0 a 1                             |        |
| `mean`                | Fase media ψ                                       | rad    |
| `fired`, `firedCount` | Quiénes completaron una vuelta en el último paso   |        |
| `measure().order`     | Coherencia promedio desde el arranque o `settle()` |        |

El último parámetro del constructor es el ritmo común en rad/s: 2π es un parpadeo por segundo. No cambia la sincronía.

Los ritmos siguen una distribución de Lorentz, de colas largas: unas pocas unidades giran muy rápido. **Al dibujarlas, limita los destellos a tres por segundo**; el modelo no lo hace.

## Posiciones

`ballLayout(n, radio)` reparte puntos en una bola y `fieldLayout(n, radio)` en un disco horizontal. Devuelven un `Float32Array` con x, y, z seguidos, sin azar. Es una forma de mostrar, no anatomía.

## Costo

Los pasos no crean objetos ni arreglos. Medido en Node 24 en el equipo de desarrollo: unos 23 µs por paso para 300 neuronas con STDP y 5 % de conexiones, y de 50 a 70 µs para 1000 osciladores.
