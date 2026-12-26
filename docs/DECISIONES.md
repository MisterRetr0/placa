# Decisiones

Una entrada por decisión que cueste deshacer. La más reciente arriba. Formato: qué, por qué, qué se descartó.

## 2026-12-26. El escenario frena los destellos por zonas, para todos los laboratorios

**Qué.** `Stage.render()` dibuja la escena en un lienzo aparte y `FlashGuard` (`packages/render/src/flash-guard.ts`) cuenta las vueltas de luminancia de cada celda de 8 px. Donde se acercan a tres destellos por segundo, la imagen se dibuja sobre su propio promedio: conserva la nitidez y parte del matiz, pero su luz no se aparta lo bastante como para destellar. Donde hay calma pasa intacta. Ningún laboratorio tiene que hacer nada. El MSAA opcional va ahora en ese lienzo aparte.
**Por qué.** En Péndulos no destellaba una lenteja sola: cada una pasa por un punto entre 1.2 y 2.2 veces por segundo. Destellaba la suma. Los arcos de varias lentejas, con sus hilos y estelas, se cruzan en la pantalla, y debajo la cuadrícula se hunde con cada una; con todos los cuerpos ocultos, la cuadrícula sola ya daba 59.8 % en Plata. Ningún cuerpo puede saber eso: solo se ve en la imagen ya sumada. En las placas claras es peor, porque absorber luz baja mucho la luminancia. Carro tenía otra versión del mismo problema: con las ruedas a tope, el suelo y el carro giran deprisa en pantalla. La cuenta mira la imagen antes de frenarla, no después: si mirara la salida, el freno se soltaría en cuanto funcionara y volvería a destellar.
**Descartado.** Bajar la luz de lo que va rápido: arregla un cuerpo, no la suma, y apaga las lentejas justo al cruzar el umbral. Un promedio simple de toda la zona: no destella, pero las lentejas desaparecen. Hundir menos la cuadrícula: con el freno puesto no cambió las cifras. Cambiar el tope o la forma de medir.

## 2026-12-26. Se publica por versiones desde el cierre de la fase 2

**Qué.** La suite sale en GitHub Pages en cuanto pase el tope de destellos, instalable y usable sin conexión, y cada release la vuelve a publicar. `v0.1.0` es preliminar, con código fuente y la web compilada en zip; cada fase cerrada suma una versión menor (fase 3, `v0.2.0`; 4, `v0.3.0`; 5, `v0.4.0`; 6, `v0.5.0`). Los instaladores, sin firma y con sumas SHA-256, salen en `v0.9.0`, y `v1.0.0` tras la revisión final. Solo se publica con el CI en verde y los destellos bajo el tope. Electron y Tauri se comparan con una prueba real antes de elegir.
**Por qué.** Así se usa y se prueba en otros equipos sin esperar a tener todo.
**Descartado.** Guardar la publicación para las fases 7 y 8.

## 2026-12-25. Los cuerpos chocan con Rapier, en su versión determinista

**Qué.** `RigidWorld` (`@placa/physics`) usa `@dimforge/rapier3d-deterministic-compat` 0.21 (Apache-2.0). El motor se baja con `import()` solo al crear un mundo; el WASM va dentro del JavaScript, así que funciona igual en Node y en Vite sin configurar nada. Paso fijo de 1/120 s.
**Por qué.** Medido con Node 24 en el mismo equipo, 600 pasos de cajas y esferas en una bandeja:

| Motor                      | ms por paso, 60 / 200 cuerpos | Cuerpos perdidos, 60 / 200 | Minificado / gzip (kB) | Última versión | Licencia   |
| -------------------------- | ----------------------------- | -------------------------- | ---------------------- | -------------- | ---------- |
| Rapier determinista 0.21.0 | 0.27 / 0.63                   | 0 / 0                      | 4266 / 1613            | 2026-09        | Apache-2.0 |
| Rapier común 0.21.0        | 0.20 / 0.73                   | 0 / 0                      | 4235 / 1607            | 2026-09        | Apache-2.0 |
| Jolt 1.1.2 (wasm-compat)   | 0.16 / 0.76                   | 0 / 0                      | 3922 / 937             | 2026-11        | MIT        |
| cannon-es 0.20.0           | 0.77 / 2.4                    | 4 / 13                     | 120 / 35               | 2022-08        | MIT        |

Todos repitieron el resultado en la misma máquina. La versión determinista de Rapier cuesta casi lo mismo que la común y promete, según su documentación, el mismo resultado entre equipos; aquí no se comprobó en dos equipos distintos. Su interfaz trae tipos y solo pide liberar el mundo.
**Descartado.** Jolt: pesa bastante menos comprimido y corre parecido, así que es el relevo si el peso de Rapier molesta; pide destruir a mano cada objeto que se le pasa. cannon-es: es diminuto, pero no se publica desde 2022, dejó cuerpos atravesando el suelo y es unas tres veces más lento. El motor lo nombraba ya PLAN.md.

## 2026-12-25. El Atlas calcula el mapa entero en cada cuadro y se mide contra un redondeo

**Qué.** Cada píxel del mapa es un péndulo doble completo que avanza en todos los cuadros, con Runge-Kutta 4 de 1/240 s en WebGPU y de 1/120 s en el procesador. La referencia es `DoublePendulumField` (`@placa/physics`), que también es el respaldo. `scripts/compare-atlas.mjs` compara las dos con un control: la misma CPU guardando cada paso con 32 bits. La gráfica no puede errar más de 4 veces lo que yerra ese control hasta 1 s, ni derivar en energía, y desde los 10 s se compara el reparto de luces. `scripts/measure-flashes.mjs` cuenta destellos en pantalla en cualquier laboratorio, en las cinco placas y sus inversas. Los gemelos se dibujan tenues, sin lenteja del medio. Un cuadro calcula como mucho 1/24 s simulado: en un equipo que no alcanza, el mapa va en cámara lenta y su edad lo dice. Con `prefers-reduced-motion` abre en pausa a los 5 s, cuando la imagen quieta ya enseña el caos.
**Por qué.** En el caos dos cálculos correctos se separan, así que comparar píxel por píxel a los 10 s no dice nada. Un primer control que solo redondeaba el arranque no servía: la gráfica redondea en cada paso. El mapa no destella, porque su luz va retrasada; los que destellaban eran los gemelos, que pasan en fila por el mismo sitio y llegaron a hacer parpadear el 37 % de un recuadro en las placas claras.
**Descartado.** Repartir el mapa entre cuadros, que daría la cifra de 2048×2048 sin calcularla. Usar el `sin` de WGSL, que solo promete un error de 2⁻¹¹ y cambia con cada gráfica. Leer el estado de vuelta para dibujarlo.

## 2026-12-25. La arena se calcula en WebGPU y se mira en WebGL

**Qué.** El escenario sigue en WebGL 2. `openCompute` y `ComputePicture` (`@placa/render`) abren un dispositivo de WebGPU y prestan un lienzo donde pinta; Three.js lo usa como textura sobre la placa. Los granos nunca vuelven al procesador: para medir baja un histograma de 65 números unas dos veces por segundo, sin esperar. Un laboratorio pide el dispositivo con `ctx.compute()`; si no hay, si se pierde o con `?backend=cpu`, la misma arena corre en `Cymatics` (`@placa/physics`), que es la referencia. `scripts/compare-cimatica.mjs` compara las dos. `ctx.setParam()` deja que un toque en la escena mueva su mando.
**Por qué.** Pasar todo el escenario a `WebGPURenderer` obligaría a reescribir cada sombreador y a mantener dos por la gente sin WebGPU. Pintar los granos en una textura cuesta lo mismo con cualquier cámara y sirve igual al respaldo.
**Descartado.** Leer las posiciones en cada cuadro para dibujarlas con WebGL (16 MB por cuadro con un millón de granos) y mover los granos en texturas de WebGL 2 (sin búferes ni sumas atómicas para medir).

## 2026-12-25. Los granos vuelan por turnos y tienen un salto mínimo

**Qué.** En `Sand` cada grano despega una vez cada 12 pasos, en línea recta y rebotando en la orilla. Reposa donde la vibración no llega a 1 g y, si despega, vuela al menos 0.012 lados de placa. El número de pasos por cuadro no cambia el resultado.
**Por qué.** Con saltos en cada paso los granos temblaban y no se veían volar. Sin salto mínimo se paraban en las dos orillas de cada línea nodal y la dibujaban doble.
**Descartado.** Aflojar la prueba de que la arena termina en las líneas nodales: sigue igual y ahora pasa con más margen (0.153 a 0.023).

## 2026-12-24. El carro tiene topes, se rescata solo y puede escribir sus medidas

**Qué.** `Gauge` admite `text` para las medidas que se dicen con palabras. En pantallas anchas las medidas quedan fijas al pie del panel, en todos los laboratorios. `Vehicle` suma puntos de contacto en los aros y en lo alto del centro de masa, que solo actúan si el carro se inclina. Las perillas llegan a 3 m/s por rueda, 50 kg, 0.3 m de masa adelante y 0.6 m hacia arriba. El contorno ideal vuelve al carro si se aleja 5 m y el carro volcado se reinicia a los 6 s.
**Por qué.** "Resbala" o "Volcado" no caben en un número y el color solo no basta. Con nueve mandos las medidas quedaban fuera de la vista. Sin esos contactos un carro volcado atravesaba el suelo. Dentro de los topes un barrido no dio ningún NaN y el peor hundimiento pasajero fue de 0.22 m.
**Descartado.** Una colisión de chasis completa (es del motor de cuerpos, no de este laboratorio) y suelos o masas sin tope.

## 2026-12-24. Los péndulos tiñen poco y suenan con cupo

**Qué.** `PendulumArray` cumple `Simulation`: gravedad, fricción y umbral son propiedades y cada cruce avisa por `onCross`, sin crear memoria por paso. En el laboratorio el tinte de cada lenteja no usa el limitador compartido `flash()`: cada una tiene el suyo, solo se tiñe su centro y entra en rampa. Todos teñidos a la vez ocupan menos que el área que WCAG considera capaz de destellar. Suenan hasta 28 notas por segundo.
**Por qué.** "Al cruzar el umbral cambia de color" pide que cambie cada péndulo; con un limitador para toda la escena solo cambiaría uno cada 0.4 s. Más notas pasarían del tope de golpes simultáneos del sonido.
**Descartado.** Teñir el cuerpo entero o el fondo.

## 2026-12-24. Un laboratorio es una carpeta y su contrato vive en la app

**Qué.** `LabDefinition` está en `apps/suite/src/lab.ts`. El catálogo se arma con las carpetas de `apps/suite/src/labs/` (`import.meta.glob`) y el laboratorio se elige por el hash de la URL. El frasco entra como primera demostración, al final del selector (`apps/suite/src/labs/frasco/`); esto matiza la entrada de abajo, que lo dejaba fuera del catálogo.
**Por qué.** El contrato une `render` y `sound`, que solo la app puede juntar. Añadir un laboratorio no toca el núcleo, y el frasco prueba el contrato de verdad.
**Descartado.** Ponerlo en `core` (arrastraría el navegador a los modelos) y una lista de laboratorios escrita a mano.

## 2026-12-24. Calidad: niveles fijos y un automático que prueba

**Qué.** Cuatro niveles (bajo, medio, alto, ultra) que cambian partículas, resolución, grano, capas y estelas en caliente. El automático empieza en medio, no juzga los tres primeros segundos, en una gráfica integrada no pasa de alto, baja tras dos segundos seguidos por debajo de 55 cuadros por segundo y sube tras cinco por encima de 58; si el nivel nuevo falla, no lo reintenta antes de un minuto, y cada fallo duplica la espera. El antialiasing no cambia: ultra dibuja al doble de densidad y reduce.
**Por qué.** En una pantalla de 60 Hz no se ve el margen libre, así que la única forma de saber si un nivel cabe es probarlo. Cambiar el MSAA obliga a crear otro contexto.
**Descartado.** Medir el tiempo de GPU con `EXT_disjoint_timer_query` (no está en todos los navegadores).

## 2026-12-24. El laboratorio vacío tiene su modelo en la app

**Qué.** El frasco con esferas que chocan vive en `apps/suite/src/vessel.ts`, con pruebas de conservación.
**Por qué.** Es una demostración de los tres paquetes, no un laboratorio del catálogo; en la fase 2 los choques vendrán de Rapier.
**Descartado.** Meterlo en `@placa/physics`.

## 2026-12-24. Mezcla según la placa y sin MSAA

**Qué.** Las placas oscuras suman luz con saturación suave; las claras la absorben como una tinción. El antialiasing del renderizador viene apagado y el material suaviza su propio borde.
**Por qué.** Ninguna mezcla depende del orden de dibujo, y en gráfica integrada quitar MSAA bajó el costo por cuadro de 7.15 a unos 4.3 ms.
**Descartado.** Mezcla aditiva en todas las placas (sobre fondo claro no se ve) y MSAA por defecto (un laboratorio con aristas puede pedirlo).

## 2026-12-24. La perilla se gira con arrastre lineal

**Qué.** Arrastrar hacia arriba o a la derecha sube el valor; 200 px recorren todo el rango.
**Por qué.** Es más estable en una perilla pequeña, sobre todo en el teléfono.
**Descartado.** Seguir el ángulo del dedo alrededor del centro.

## 2026-12-24. El repositorio solo lleva lo del proyecto

**Qué.** Se publican el código fuente, las pruebas, la documentación y lo necesario para compilar y desplegar. Las notas de trabajo y la configuración de herramientas personales se quedan en el equipo.
**Por qué.** Quien clona quiere el proyecto; más adelante habrá además versiones con instaladores y código fuente.
**Descartado.** Publicar la carpeta de trabajo completa.

## 2026-12-24. Paquetes separados desde el inicio

**Qué.** Los modelos viven en paquetes sin dependencias del navegador.
**Por qué.** El proyecto quiere que otras personas tomen piezas y que los mismos modelos corran en barridos de cómputo.
**Descartado.** Una sola aplicación con todo dentro: más rápida de empezar, imposible de reutilizar.

## 2026-12-24. Neuroevolución antes que refuerzo profundo

**Qué.** Caminar y manejar se aprenden evolucionando redes pequeñas.
**Por qué.** Se entiende completo, corre en el navegador y se ve aprender en segundos.
**Descartado por ahora.** PPO y similares. El entorno `reset / step / reward` de la fase 3 les deja la puerta abierta.
