# Aprender simulando

Una ruta para entender lo que hay debajo. Cada parada tiene una idea, un archivo para leer y un experimento para romper algo a propósito.

## 1. Cambio: derivadas y pasos

**Idea.** Una simulación pregunta una y otra vez: ¿cuánto cambia esto en un instante pequeñito? Después suma ese cambio.

**Leer.** `packages/core/src/stepper.ts` y `packages/physics/src/pendulum.ts`.

**Romper.** Sube el paso de tiempo de los péndulos de 1/240 a 1/5 y mira la energía. Debería quedarse quieta. ¿Desde qué paso deja de hacerlo?

## 2. Energía: el detector de mentiras

**Idea.** Si nada entra ni sale, la energía total no cambia. Cuando cambia, el culpable suele ser el método.

**Leer.** `energy()` en `double-pendulum.ts`.

**Romper.** Cambia Runge-Kutta por el método de Euler simple. Verás energía que aparece de la nada.

## 3. Caos: exacto e impredecible

**Idea.** Dos arranques casi idénticos pueden terminar en lugares opuestos aunque las reglas sean exactas.

**Leer.** La prueba "una diferencia mínima explota en el caos" en `tests/physics.test.ts`. En la suite, el laboratorio "Atlas del caos".

**Romper.** Busca un par de ángulos que no se descontrole. Hay islas enteras: en el Atlas son las zonas lisas. Aumenta una orilla y verás islas más chicas.

## 4. Vectores y fuerzas

**Idea.** Una fuerza empuja; aplicada lejos del centro de masa, además gira.

**Leer.** `push` en `packages/physics/src/vehicle.ts`. En la suite, el laboratorio "Carro".

**Romper.** Pon el centro de masa a 0.75 m y toma una curva a 3 m/s. Calcula antes si va a volcar comparando `v²/r` con `g · ancho / (2 · altura)`.

**Y además.** En el laboratorio "Cuerpos", pon Forma en esfera y Descentre en 80: ¿de qué lado quedan al parar? Lee `massProperties` en `packages/physics/src/rigid-shapes.ts`. Luego compara la goma con la madera: la altura de un rebote es la anterior por el cuadrado del coeficiente de restitución.

## 5. Ondas y modos

**Idea.** Un objeto que vibra tiene figuras favoritas. Cualquier vibración es una suma de ellas.

**Leer.** `packages/physics/src/plate.ts`. En la suite, el laboratorio "Cimática".

**Romper.** Deja un solo modo activo y compara la figura con la suma completa.

## 6. Números complejos y cuántica

**Idea.** Un número complejo es una flechita que gira. Una onda cuántica pone una en cada punto; donde dos flechitas se oponen, se cancelan.

**Leer.** `packages/physics/src/quantum.ts`. Son dos ondas que se empujan por turnos.

**Romper.** Cambia la separación de las rendijas y mide la distancia entre franjas. Compárala con `longitud de onda × distancia / separación`.

## 7. Umbrales y neuronas

**Idea.** Una neurona suma lo que recibe, olvida poco a poco y dispara al llegar al límite.

**Leer.** `packages/neuro/src/lif.ts`.

**Romper.** Conecta dos neuronas para que se exciten una a la otra. ¿Qué pasa si la conexión es muy fuerte?

## 8. Orden que aparece

**Idea.** Muchos elementos simples pueden ponerse de acuerdo de golpe, sin director.

**Leer.** `packages/neuro/src/kuramoto.ts` y `examples/sincronia.mjs`.

**Romper.** Añade más valores cerca de 2, el punto crítico. ¿Se vuelve más brusca la curva con más osciladores?

## 9. Aprender

**Idea.** Evolucionar es probar variantes y quedarse con lo que funciona. Con refuerzo, lo que salió bien se vuelve más probable.

**Leer.** `nextGeneration` en `packages/agents/src/network.ts` y `play` en `signals.ts`.

**Romper.** Pon la mutación en 0 y luego en 1. Los dos extremos fallan, por motivos distintos.

## 10. Ritmos casi iguales

**Idea.** El periodo de un péndulo depende de su largo y de la gravedad. Si cada uno da una oscilación más que su vecino en el mismo tiempo, se desfasan, dibujan serpientes y vuelven a juntarse.

**Leer.** El constructor y `cycleSeconds` en `packages/physics/src/pendulum.ts`. En la suite, el laboratorio "Péndulos".

**Romper.** Calcula antes cuánto durará el ciclo en la Luna y compruébalo con el avance del ciclo. Luego suelta desde 60° en vez de 20°: ¿por qué tarda más?

## Cómo usar una IA para estudiar

Pídele que no te dé la respuesta primero: "Quiero entender por qué se vuelca el carro. Hazme preguntas hasta que lo deduzca y después revisa mi razonamiento con el código".
