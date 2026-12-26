# Estética

Una radiografía sobre un negatoscopio, vista con un microscopio. Los cuerpos son luz translúcida con su interior a la vista; los mandos son objetos físicos, pocos y bien hechos.

## Color

Los colores salen de tinciones y películas reales, no de una paleta de neón. Cada escena usa una base, un cuerpo y **un solo** tinte vivo.

| Placa         | Fondo     | Cuerpo    | Tinte     | De dónde sale                            |
| ------------- | --------- | --------- | --------- | ---------------------------------------- |
| Radiografía   | `#10262B` | `#D9EEE9` | `#FF7D8E` | Película de base azulada, contraste rosa |
| Histología    | `#F3E3EA` | `#5B3A86` | `#E0527F` | Hematoxilina y eosina                    |
| Fluorescencia | `#07120F` | `#5E8BFF` | `#6BF0A6` | Núcleos azules, proteína verde           |
| Plata         | `#E9DFC4` | `#2B211B` | `#A8481F` | Tinción de Golgi: neuronas en silueta    |
| Diatomea      | `#DDE8E4` | `#3E6E6B` | `#E0A03A` | Campo claro, sílice y pigmento dorado    |

El tinte marca lo que importa: un umbral cruzado, un músculo activo, una rueda que resbala, una neurona que dispara. Si todo está teñido, nada lo está.

La regla del tinte único vale para los objetos. Los mapas de datos usan todo el color que su escala necesite: luminosidad uniforme para magnitudes, escala circular para ángulos y fases, dos tonos desde un neutro para diferencias. Siempre con leyenda, revisado para daltonismo y con el mismo tope de destellos.

Un interruptor invierte la placa entre negativo y positivo, como mirar la película al trasluz.

## Material radiográfico

El borde brilla más que el centro porque el rayo atraviesa más material. Punto de partida:

```glsl
float facing = abs(dot(normalize(vNormal), normalize(vView)));
float light = base + rim * pow(1.0 - facing, 2.4);
gl_FragColor = vec4(color * light, 1.0); // mezcla aditiva, sin escribir profundidad
```

- Todo cuerpo tiene interior: capas, núcleo, eje, centro de masa. Es lo que lo vuelve creíble.
- Las texturas salen de lo microscópico: trabéculas de hueso, sílice de diatomea, espuma, arena cinética, película de jabón, ferrofluido.
- Las texturas se calculan en el sombreador. Si se usa una imagen real, debe tener licencia libre y crédito en `docs/CREDITOS.md`.
- Una capa muy leve de grano de película. Nada de desenfoque encima de todo.

## La cuadrícula

El fondo es una malla de cuadros alternados hecha de masas y resortes:

- El cursor la abomba como una gota sobre papel.
- Los cuerpos de la simulación la hunden según su posición en pantalla.
- Cada nodo contagia a sus vecinos, así que la deformación viaja como onda y se asienta.
- El contraste es bajo: se siente antes de verse. Los cuadros alternados hacen que se lea como relieve.

## Mandos

- Perillas de metal, interruptores y portaobjetos de vidrio con etiqueta para elegir laboratorio.
- Una sola fuente de luz, desde arriba a la izquierda, en todos los objetos.
- Se giran arrastrando. Debajo hay un `<input type="range">` real, así que también funcionan con flechas y lector de pantalla.
- La gravedad se imanta a los planetas.
- Nada decorativo que parezca un control y no lo sea.

## Por qué algo satisface

Guía de diseño, no ley científica. Cada escena debería tener al menos tres:

- **Cierre:** algo encaja, se alinea o se completa.
- **Anticipación cumplida:** se ve venir y ocurre a tiempo.
- **Asentamiento:** el movimiento se apaga suave, sin cortes.
- **Sonido pegado al contacto:** golpe y nota en el mismo cuadro.
- **Repetición con variación:** el patrón vuelve, pero nunca idéntico.
- **Material legible:** se adivina cómo se sentiría al tacto.

## Límites

- Nunca más de tres destellos por segundo, siguiendo [WCAG 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html).
- El sonido empieza solo tras un gesto, pasa por un limitador y se apaga con un botón visible.
- `prefers-reduced-motion` abre en pausa y deja quieta la cuadrícula.
- Texto con contraste de 4.5 a 1 o más. Ningún dato depende solo del color.
- Inspirarse en otras obras sí; copiar su imagen o su sonido, no.
