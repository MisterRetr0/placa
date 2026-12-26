# Rendimiento

Medido el 2026-12-24, salvo donde se diga, con la suite compilada, en un portátil con NVIDIA GeForce RTX 4050 Laptop GPU e Intel UHD Graphics (procesador Intel Core i5-12450HX), Windows 11 y pantalla de 144 Hz.

## Cómo repetirlo

```bash
npm run build
node scripts/measure.mjs carpeta-de-capturas --lab=pendulos --seconds=10
```

Necesita Chrome o Edge instalados. El guion compila la suite, la sirve, comprueba en cada corrida qué gráfica dibujó, mide, saca capturas y cierra el servidor. Con `--headed` abre ventanas visibles.

Si Windows tiene una gráfica fijada para un navegador, las banderas `--force_low_power_gpu` y `--force_high_performance_gpu` no la cambian. En este equipo Chrome dibujaba siempre con la RTX, así que la Intel se midió con Edge.

## Cómo leer las tablas

- **Cuadros/s**: con refresco normal, tope de 144.
- **P99**: el 1 % de los intervalos entre cuadros es más largo que esto. A 60 cuadros por segundo un cuadro dura 16.7 ms.
- **ms por cuadro**: intervalo medio sin esperar al refresco; es lo que cuesta un cuadro completo.
- **ms de CPU**: física, cuadrícula y órdenes de dibujo.

## Péndulos

Una corrida de 8 s por celda, con los mandos de fábrica (21 péndulos) y sin sonido.

| Gráfica y nivel  | Tamaño    | Cuadros/s | P99 (ms) | ms por cuadro | ms de CPU |
| ---------------- | --------- | --------- | -------- | ------------- | --------- |
| RTX 4050, ultra  | 1440×900  | 128       | 20.8     | 3.35          | 4.3       |
| RTX 4050, ultra  | 1920×1080 | 136.7     | 14       | 3.28          | 3.8       |
| Intel UHD, bajo  | 1440×900  | 142       | 13.8     | 3.61          | 3.5       |
| Intel UHD, bajo  | 1920×1080 | 139.4     | 13.9     | 4.07          | 4.2       |
| Intel UHD, bajo  | 390×844   | 144       | 7.4      | 0.77          | 1.3       |
| Intel UHD, medio | 1440×900  | 144       | 7.2      | 2.65          | 2.1       |
| Intel UHD, medio | 1920×1080 | 143.3     | 7.3      | 3.57          | 4.0       |
| Intel UHD, medio | 390×844   | 144       | 7.4      | 0.92          | 1.5       |
| Intel UHD, alto  | 1440×900  | 141       | 13.9     | 3.62          | 3.9       |
| Intel UHD, alto  | 1920×1080 | 123.3     | 14.1     | 5.36          | 5.9       |

Bajo y medio pasan de 60 cuadros por segundo en los tres tamaños, también en el 1 % más lento. El automático llega a ultra en la RTX y a alto en la Intel, los dos a 144 (P99 de 7.1 y 7.2 ms).

## Carro

Una corrida de 8 s por celda, con los mandos de fábrica (asfalto, relieve 0.15 m) y sin sonido.

| Gráfica y nivel  | Tamaño    | Cuadros/s | P99 (ms) | ms por cuadro | ms de CPU |
| ---------------- | --------- | --------- | -------- | ------------- | --------- |
| RTX 4050, ultra  | 1440×900  | 144       | 7.1      | 0.99          | 0.82      |
| RTX 4050, ultra  | 1920×1080 | 144       | 7.1      | 1.14          | 0.95      |
| Intel UHD, bajo  | 1440×900  | 141.5     | 7.3      | 2.43          | 0.94      |
| Intel UHD, bajo  | 1920×1080 | 144       | 7.2      | 2.60          | 0.92      |
| Intel UHD, bajo  | 390×844   | 144       | 7.2      | 1.34          | 0.90      |
| Intel UHD, medio | 1440×900  | 144       | 7.2      | 3.09          | 0.84      |
| Intel UHD, medio | 1920×1080 | 144       | 7.3      | 4.14          | 1.88      |
| Intel UHD, medio | 390×844   | 144       | 7.2      | 1.27          | 0.64      |
| Intel UHD, alto  | 1440×900  | 143.8     | 7.2      | 5.40          | 1.24      |
| Intel UHD, alto  | 1920×1080 | 104       | 14.2     | 6.55          | 1.47      |

Bajo y medio pasan de 60 cuadros por segundo en los tres tamaños, también en el 1 % más lento. El automático llega a ultra en la RTX y a alto en la Intel.

## Cimática

Medido el 2026-12-25. Una corrida de 8 s por celda, con los mandos de fábrica y sin sonido. El respaldo en CPU se fuerza con `--backend=cpu`.

### Granos en WebGPU

| Gráfica y nivel  | Tamaño    | Granos    | Cuadros/s | P99 (ms) | ms por cuadro | ms de CPU |
| ---------------- | --------- | --------- | --------- | -------- | ------------- | --------- |
| RTX 4050, ultra  | 1440×900  | 1 000 000 | 144       | 7.1      | 0.66          | 0.75      |
| RTX 4050, ultra  | 1920×1080 | 1 000 000 | 144       | 7.1      | 1.64          | 0.74      |
| Intel UHD, bajo  | 1440×900  | 40 000    | 144       | 7.2      | 2.96          | 1.05      |
| Intel UHD, bajo  | 1920×1080 | 40 000    | 144       | 7.2      | 2.79          | 1.09      |
| Intel UHD, bajo  | 390×844   | 40 000    | 144       | 7.1      | 1.00          | 0.88      |
| Intel UHD, medio | 1440×900  | 100 000   | 136.6     | 14       | 3.83          | 1.01      |
| Intel UHD, medio | 1920×1080 | 100 000   | 98.4      | 14.1     | 5.36          | 1.72      |
| Intel UHD, medio | 390×844   | 100 000   | 144       | 7.2      | 1.17          | 0.95      |
| Intel UHD, alto  | 1440×900  | 250 000   | 82.7      | 21       | 6.65          | 1.42      |
| Intel UHD, alto  | 1920×1080 | 250 000   | 63.8      | 21.1     | 8.99          | 2.27      |

La meta de ultra, un millón de granos a 60 cuadros por segundo a 1440×900 en la RTX, se cumple con holgura. Aquí los «ms por cuadro» se quedan cortos: la arena avanza 120 veces por segundo, y sin esperar al refresco muchos cuadros no tienen nada nuevo que calcular.

### Respaldo en CPU

| Gráfica y nivel  | Tamaño    | Granos  | Cuadros/s | P99 (ms) | ms por cuadro | ms de CPU |
| ---------------- | --------- | ------- | --------- | -------- | ------------- | --------- |
| RTX 4050, ultra  | 1440×900  | 160 000 | 108.7     | 20.9     | 4.81          | 9.89      |
| RTX 4050, ultra  | 1920×1080 | 160 000 | 105.3     | 20.8     | 7.74          | 12.47     |
| Intel UHD, bajo  | 1440×900  | 12 000  | 144       | 7.2      | 2.72          | 2.05      |
| Intel UHD, bajo  | 1920×1080 | 12 000  | 144       | 7.2      | 2.40          | 2.63      |
| Intel UHD, bajo  | 390×844   | 12 000  | 144       | 7.5      | 0.88          | 2.15      |
| Intel UHD, medio | 1440×900  | 40 000  | 143.5     | 7.3      | 2.95          | 4.14      |
| Intel UHD, medio | 1920×1080 | 40 000  | 138.3     | 14       | 4.29          | 3.55      |
| Intel UHD, medio | 390×844   | 40 000  | 144       | 7.4      | 0.85          | 4.43      |
| Intel UHD, alto  | 1440×900  | 100 000 | 136.2     | 14       | 4.94          | 5.83      |
| Intel UHD, alto  | 1920×1080 | 100 000 | 97.7      | 14.2     | 7.40          | 7.87      |

Bajo y medio pasan de 60 cuadros por segundo en los tres tamaños con los dos cálculos, también en el 1 % más lento. Alto y ultra no siempre: su media pasa de 60, pero el 1 % más lento cae a unos 48 en la Intel con WebGPU y en la RTX con el respaldo.

El automático llegó a ultra en la RTX (144 con WebGPU, 122.4 con el respaldo) y a alto en la Intel (64.3 y 131.8). El 64.3 es de cuando alto tenía 400 000 granos; se bajó a 250 000 por esa cifra y el automático no se repitió.

### ¿Calculan lo mismo?

```bash
node scripts/compare-cimatica.mjs
```

Compara 200 000 granos en cinco ajustes de mandos y cinco momentos, de 0 a 960 pasos. El azar es distinto en cada versión, así que se compara el reparto: D es la distancia de Kolmogórov-Smirnov entre las distribuciones de |amplitud| bajo los granos. Dos corridas correctas pasan de 0.0062 una vez en mil.

| Gráfica   | Comparaciones dentro | Peor D (tope 0.0062) | Peor diferencia de orden |
| --------- | -------------------- | -------------------- | ------------------------ |
| RTX 4050  | 25 de 25             | 0.0037               | 0.0028                   |
| Intel UHD | 25 de 25             | 0.0037               | 0.0028                   |

La CPU contra sí misma, con otra semilla, da hasta 0.0044. El tope del orden son 4 errores típicos y cambia en cada caso, de 0.0008 a 0.0096. Sin pasos, cuando el azar todavía no entra, D es de 0.00001 como mucho.

## Atlas del caos

Medido el 2026-12-25. Una corrida de 8 s por celda, con los mandos de fábrica, Tiempo en 1× y sin sonido. El respaldo en CPU se fuerza con `--backend=cpu`.

### Mapa en WebGPU

| Gráfica y nivel  | Tamaño    | Péndulos  | Cuadros/s | P99 (ms) | ms por cuadro | ms de CPU |
| ---------------- | --------- | --------- | --------- | -------- | ------------- | --------- |
| RTX 4050, ultra  | 1440×900  | 4 194 304 | 144       | 7.2      | 2.45          | 1.51      |
| RTX 4050, ultra  | 1920×1080 | 4 194 304 | 144       | 7.1      | 2.63          | 1.07      |
| Intel UHD, bajo  | 1440×900  | 147 456   | 139.3     | 13.9     | 5.50          | 1.81      |
| Intel UHD, bajo  | 1920×1080 | 147 456   | 124.8     | 14.1     | 3.68          | 4.33      |
| Intel UHD, bajo  | 390×844   | 147 456   | 144       | 7.2      | 3.64          | 1.21      |
| Intel UHD, medio | 1440×900  | 200 704   | 121.7     | 14       | 4.66          | 1.60      |
| Intel UHD, medio | 1920×1080 | 200 704   | 112.7     | 14.1     | 6.76          | 1.67      |
| Intel UHD, medio | 390×844   | 200 704   | 144       | 7.1      | 4.56          | 1.29      |
| Intel UHD, alto  | 1440×900  | 409 600   | 79.9      | 21       | 8.64          | 2.07      |
| Intel UHD, alto  | 1920×1080 | 409 600   | 60.8      | 21.1     | 13.66         | 2.24      |

La meta de ultra, 2048×2048 péndulos a 60 cuadros por segundo en la RTX, se cumple: 144, el tope de la pantalla. El mapa avanza entero, sin repartirlo entre cuadros, con Runge-Kutta 4 de 1/240 s. En 8 s de reloj la edad del mapa creció 1.000 segundos por segundo, igual que en medio en la Intel con los dos cálculos.

Aquí los «ms por cuadro» también se quedan cortos: sin esperar al refresco, muchos cuadros no traen un paso nuevo. Si un equipo baja de 24 cuadros por segundo, el mapa va en cámara lenta en vez de pedir cada vez más pasos, y «Edad del mapa» cuenta solo lo calculado.

### Respaldo en CPU

| Gráfica y nivel  | Tamaño    | Péndulos | Cuadros/s | P99 (ms) | ms por cuadro | ms de CPU |
| ---------------- | --------- | -------- | --------- | -------- | ------------- | --------- |
| RTX 4050, ultra  | 1440×900  | 20 736   | 137       | 14       | 4.12          | 5.34      |
| RTX 4050, ultra  | 1920×1080 | 20 736   | 134.3     | 13.9     | 3.23          | 5.47      |
| Intel UHD, bajo  | 1440×900  | 9 216    | 144       | 7.2      | 4.08          | 5.05      |
| Intel UHD, bajo  | 1920×1080 | 9 216    | 144       | 7.2      | 2.57          | 2.53      |
| Intel UHD, bajo  | 390×844   | 9 216    | 144       | 7.4      | 1.75          | 3.80      |
| Intel UHD, medio | 1440×900  | 16 384   | 143       | 7.4      | 3.04          | 3.50      |
| Intel UHD, medio | 1920×1080 | 16 384   | 124.7     | 14.1     | 5.48          | 6.95      |
| Intel UHD, medio | 390×844   | 16 384   | 143.4     | 7.1      | 3.37          | 4.44      |
| Intel UHD, alto  | 1440×900  | 20 736   | 121.8     | 14.1     | 4.82          | 6.58      |
| Intel UHD, alto  | 1920×1080 | 20 736   | 101.1     | 20.7     | 10.24         | 9.11      |

Bajo y medio pasan de 60 cuadros por segundo en los tres tamaños con los dos cálculos, también en el 1 % más lento. Alto en la Intel los da de media, pero su 1 % más lento cae a unos 48.

El automático llegó a ultra en la RTX con WebGPU (144). En la Intel con WebGPU probó alto y medio y se quedó en bajo (133.7), aunque medio, fijo, sostiene 121.7. Con el respaldo se quedó en bajo en la RTX (143.8) y en alto en la Intel (137). La corrida de la RTX es de cuando ultra tenía 25 600 péndulos en CPU; no llegó a probarlo.

### ¿Calculan lo mismo?

```bash
node scripts/compare-atlas.mjs
```

Compara 128×128 péndulos en cuatro ventanas y seis momentos, de 0 a 20 s, contra la CPU de 64 bits. En el caos dos cálculos correctos se separan, así que hay un control: la misma CPU guardando cada paso con 32 bits. Hasta 1 s la gráfica no puede errar más de 4 veces lo que yerra el control, una por cada evaluación de Runge-Kutta. Desde los 10 s se compara el reparto de luces con D, la distancia de Kolmogórov-Smirnov, que dos corridas correctas pasan de 0.0215 una vez en mil.

| Gráfica   | Comparaciones dentro | Peor D (tope 0.0215) |
| --------- | -------------------- | -------------------- |
| RTX 4050  | 24 de 24             | 0.0133               |
| Intel UHD | 24 de 24             | 0.0115               |

| Error mediano, en radianes | WebGPU     | Control    |
| -------------------------- | ---------- | ---------- |
| Mapa entero, 1 s           | 1.0 × 10⁻⁶ | 9.5 × 10⁻⁷ |
| Zona de caos a 16×, 1 s    | 1.8 × 10⁻⁶ | 1.7 × 10⁻⁶ |
| Zona de caos a 16×, 10 s   | 0.69       | 0.70       |
| Zona de orden a 16×, 20 s  | 3.6 × 10⁻⁶ | 4.9 × 10⁻⁷ |

El peor caso juzgado erró 1.9 veces lo del control. La energía deriva en promedio 1.2 × 10⁻⁴ J/kg en 20 s, igual en las dos, sobre una escala de 29. En la zona de caos, a los 10 s, solo el 8.3 % de los péndulos sigue a menos de 0.01 rad de su par, también en el control: el mapa es fiel como reparto, no péndulo a péndulo.

### Destellos

```bash
node scripts/measure-flashes.mjs --lab=atlas --set=Tiempo:2 --set=Gemelos:12
```

Según la WCAG 2.3.1, un destello es un par de cambios opuestos de luminancia relativa de al menos 0.1, con el lado oscuro bajo 0.80. No puede haber más de tres por segundo en más de un cuarto de un recuadro de 341×256 píxeles. El guion mira la pantalla en cada cuadro, por celdas, y da el peor recuadro: qué parte pasa de tres destellos por segundo a la vez, y qué parte lo hace en algún momento del mismo segundo, que es más estricto. El tope es 25 %.

| Caso, en la peor de las diez placas | A la vez (%) | En un segundo (%) |
| ----------------------------------- | ------------ | ----------------- |
| De fábrica                          | 3.9          | 4.4               |
| Tiempo 2× y 12 gemelos              | 17.8         | 20.6              |
| Lo mismo a 256×                     | 18.0         | 20.6              |
| Lo mismo en CPU                     | 12.4         | 15.5              |
| Lo mismo en ultra                   | 18.6         | 21.9              |

Pasan las 50 combinaciones, medidas en la RTX a unos 143 cuadros por segundo (de 48 a 71 en CPU). Alguna celda suelta llega a 13 por segundo: son las puntas de los gemelos al pasar, y ocupan poca área. El mapa no destella, porque su luz sigue a los péndulos con 0.16 s de retraso.

## Cuerpos

Medido el 2026-12-25, con otros programas trabajando a la vez en el equipo. Una corrida de 8 s por celda, con los mandos de fábrica y sin sonido. A los pocos segundos de abrir hay unos 30 cuerpos.

| Gráfica y nivel  | Tamaño    | Cuadros/s | P99 (ms) | ms por cuadro | ms de CPU |
| ---------------- | --------- | --------- | -------- | ------------- | --------- |
| RTX 4050, ultra  | 1440×900  | 144       | 7.2      | 1.73          | 2.26      |
| RTX 4050, ultra  | 1920×1080 | 144       | 7.4      | 4.73          | 2.60      |
| Intel UHD, bajo  | 1440×900  | 144       | 7.2      | 2.01          | 3.04      |
| Intel UHD, bajo  | 1920×1080 | 143.9     | 7.2      | 2.72          | 3.46      |
| Intel UHD, bajo  | 390×844   | 144       | 7.2      | 1.43          | 1.45      |
| Intel UHD, medio | 1440×900  | 130.3     | 20.9     | 3.18          | 3.42      |
| Intel UHD, medio | 1920×1080 | 142.7     | 7.3      | 4.98          | 3.96      |
| Intel UHD, medio | 390×844   | 144       | 7.2      | 1.03          | 1.89      |
| Intel UHD, alto  | 1440×900  | 143       | 7.3      | 3.83          | 4.10      |
| Intel UHD, alto  | 1920×1080 | 102.7     | 14.2     | 6.61          | 4.73      |

Con la bandeja en el tope de cada nivel, tras pulsar «Lanzar» 160 veces:

| Gráfica y nivel  | Tamaño    | Cuerpos | Cuadros/s | P99 (ms) | ms de CPU |
| ---------------- | --------- | ------- | --------- | -------- | --------- |
| Intel UHD, bajo  | 1440×900  | 30      | 144       | 7.2      | 3.05      |
| Intel UHD, bajo  | 1920×1080 | 30      | 137.7     | 14       | 2.56      |
| Intel UHD, medio | 1440×900  | 45      | 143.9     | 7.1      | 3.48      |
| Intel UHD, medio | 1920×1080 | 45      | 119.2     | 20.7     | 4.84      |
| RTX 4050, ultra  | 1440×900  | 150     | 137       | 14       | 4.33      |
| RTX 4050, ultra  | 1920×1080 | 150     | 125       | 14       | 8.30      |

Bajo y medio pasan de 60 cuadros por segundo de media en los tres tamaños. En medio hubo corridas en que el 1 % más lento cayó a unos 48 cuadros por segundo; en otras de la misma celda no pasó de 14 ms. El automático llegó a ultra en la RTX (144) y a alto en la Intel (117.3).

### Carga

El motor de física va aparte y solo se baja al abrir «Cuerpos»: 4367 kB, 1677 kB comprimido. La carga inicial pasó de 624.5 a 628.7 kB (de 164.5 a 166.2 kB comprimido), por la ficha del laboratorio. La escena suma 13 kB. No se midió cuánto tarda en bajar por una red lenta.

### Destellos

`node scripts/measure-flashes.mjs --lab=cuerpos`, en medio y en la RTX: las diez placas pasan. La peor tuvo 5.3 % del recuadro a la vez y 7.3 % en un segundo, con un tope de 25 %.

## Frasco

Se hicieron dos corridas seguidas; cada celda dice primera / segunda. Varían bastante porque el equipo no estaba dedicado solo a medir.

### Ultra en la RTX 4050 (3 000 000 de granos, densidad 2)

| Tamaño    | Cuadros/s    | P99 (ms)  | ms por cuadro | ms de CPU |
| --------- | ------------ | --------- | ------------- | --------- |
| 1440×900  | 144 / 99.5   | 7.4 / 21  | 6.1 / 8.4     | 2.7 / 1.7 |
| 1920×1080 | 134.1 / 87.5 | 14 / 20.9 | 8.6 / 10.2    | 1.7 / 2.2 |

La media queda por encima de 60 en las dos corridas. En la segunda, el 1 % más lento cae a unos 48 cuadros por segundo. Una tercera corrida aparte dio a 1920×1080 una media de 81.4 y un P99 de 27.8 ms, unos 36 cuadros por segundo en el 1 % más lento: ultra no sostiene 60 en todos los cuadros.

### Intel UHD Graphics

| Nivel | Tamaño    | Cuadros/s    | P99 (ms)    | ms por cuadro | ms de CPU |
| ----- | --------- | ------------ | ----------- | ------------- | --------- |
| Bajo  | 1440×900  | 144 / 144    | 7.2 / 7.2   | 1.7 / 3.8     | 1.1 / 2.2 |
| Bajo  | 1920×1080 | 144 / 144    | 7.2 / 7.1   | 1.7 / 4.5     | 1.0 / 2.9 |
| Bajo  | 390×844   | 144 / 144    | 7.2 / 7.2   | 0.7 / 1.5     | 0.6 / 0.8 |
| Medio | 1440×900  | 140.7 / 144  | 7.3 / 7.1   | 2.3 / 3.5     | 0.9 / 2.3 |
| Medio | 1920×1080 | 138.2 / 144  | 14.1 / 7.2  | 3.5 / 3.5     | 1.3 / 3.0 |
| Medio | 390×844   | 144 / 132    | 7.4 / 27.9  | 0.9 / 3.0     | 0.6 / 1.3 |
| Alto  | 1440×900  | 129.7 / 11.2 | 14 / 326    | 5.6 / 6.2     | 2.9 / 2.0 |
| Alto  | 1920×1080 | 86 / 85.1    | 20.8 / 14.3 | 6.9 / 7.9     | 3.4 / 3.8 |

Bajo y medio llegan a 60 cuadros por segundo en los tres tamaños. La cifra de 11.2 en alto fue un atasco de esa corrida: repetida tres veces aparte dio 119.8, 123.4 y 119.1.

Ultra no es para esta gráfica: forzado a mano da unos 13 cuadros por segundo a 1440×900.

### El automático (45 s y 10 s de medida, 1440×900)

| Gráfica   | Recorrido          | Cuadros/s     | P99 (ms) |
| --------- | ------------------ | ------------- | -------- |
| RTX 4050  | medio, alto, ultra | 111.3 / 120.3 | 21 / 21  |
| Intel UHD | medio, alto        | 129.9 / 130.3 | 14 / 14  |

En la integrada el automático no prueba ultra.

## Destellos en los seis laboratorios

Medido el 2026-12-26 con `scripts/measure-flashes.mjs` en la RTX 4050, nivel medio, 1440×900, 6 s por placa y una sola corrida por caso. La cifra es la parte del peor recuadro que destella a la vez, y el tope es 25 %. Pasan las 230 mediciones. Se hicieron con el promedio del freno a resolución completa; la versión final lo lleva a media resolución y se comprobó después, más abajo. Las cifras de arriba en Atlas y Cuerpos son de antes del freno de destellos.

| Laboratorio | Mandos                                                            | La peor de las diez placas (%) |
| ----------- | ----------------------------------------------------------------- | ------------------------------ |
| Péndulos    | De fábrica                                                        | 0.2                            |
| Péndulos    | Extremo                                                           | 4.0                            |
| Péndulos    | Extremo, Umbral 15°                                               | 4.7                            |
| Péndulos    | Extremo, Umbral -15°                                              | 5.2                            |
| Péndulos    | Extremo, Tinte 1.5 s                                              | 8.6                            |
| Péndulos    | 8 péndulos, Tiempo 2×, Gravedad 25                                | 0.1                            |
| Carro       | De fábrica                                                        | 0.0                            |
| Carro       | Ruedas 3 y 2.5 m/s, Relieve 0.5 m, Gravedad 25                    | 0.1                            |
| Carro       | Ruedas 3 y -3 m/s, Tiempo 2×                                      | 3.5                            |
| Carro       | Ruedas 3 y 2.5, Relieve 0.5, Gravedad 25, 2×                      | 0.1                            |
| Cimática    | De fábrica, y lo mismo en CPU                                     | 0.0                            |
| Cimática    | Fuerza 50 g, 80 Hz, Grosor 0.7 mm, 2×, «Esparcir»; también en CPU | 0.0                            |
| Cimática    | Fuerza 50 g, 2000 Hz, 2×, «Esparcir»                              | 0.0                            |
| Frasco      | De fábrica                                                        | 0.1                            |
| Frasco      | Atracción 2.5, Estela 6, 2×                                       | 0.1                            |
| Frasco      | Atracción 2.5, Estela 0.5, 2×                                     | 0.0                            |
| Atlas       | De fábrica                                                        | 0.1                            |
| Atlas       | 12 gemelos, 2×                                                    | 0.1                            |
| Atlas       | 12 gemelos, 2×, Aumento 256×                                      | 0.1                            |
| Cuerpos     | De fábrica                                                        | 0.2                            |
| Cuerpos     | Tamaño 0.34 m, 2×, «Lanzar»                                       | 0.4                            |

Péndulos pasaba del tope, y Carro también con las ruedas a tope: con reloj simulado a 144 cuadros por segundo, 4 s por placa, dio hasta 96.5 % en Radiografía invertida. La causa y el arreglo están en [DECISIONES.md](DECISIONES.md). Así quedó Péndulos, placa por placa:

| Placa                    | De fábrica, antes (%) | De fábrica, ahora (%) | Extremo, antes (%) | Extremo, ahora (%) |
| ------------------------ | --------------------- | --------------------- | ------------------ | ------------------ |
| Radiografía              | 21.8                  | 0.0                   | 51.2               | 0.0                |
| Histología               | 70.6                  | 0.1                   | 93.2               | 1.6                |
| Fluorescencia            | 11.6                  | 0.0                   | 39.8               | 0.0                |
| Plata                    | 71.9                  | 0.0                   | 91.5               | 2.1                |
| Diatomea                 | 69.3                  | 0.0                   | 90.4               | 0.1                |
| Radiografía, invertida   | 76.3                  | 0.1                   | 94.3               | 4.0                |
| Histología, invertida    | 1.5                   | 0.0                   | 26.9               | 0.0                |
| Fluorescencia, invertida | 61.6                  | 0.2                   | 87.1               | 2.8                |
| Plata, invertida         | 23.0                  | 0.0                   | 51.3               | 0.0                |
| Diatomea, invertida      | 16.4                  | 0.0                   | 46.9               | 0.0                |

De fábrica: `node scripts/measure-flashes.mjs --lab=pendulos --seconds=6`. Extremo: lo mismo con `--set=Cantidad:32 --set=Tinte:0.2 --set=Gravedad:25 --set=Ángulo:60 --set=Tiempo:2`.

El guion mide cambios de luz. El destello rojo saturado, que la WCAG cuenta aparte, no se comprobó.

### Con la versión final del freno

Después de esa tabla el promedio pasó a media resolución, y lo frenado dejó de subir de color al aclararse. Se repitieron los casos que más daban, con corridas cortas de una placa (derecha e invertida), empezando con la gráfica por debajo de 70 °C. Pasan las 76.

| Laboratorio | Mandos                                     | Placas miradas | La peor (%) |
| ----------- | ------------------------------------------ | -------------- | ----------- |
| Péndulos    | De fábrica                                 | Las diez       | 0.2         |
| Péndulos    | Extremo                                    | Las diez       | 5.0         |
| Péndulos    | Extremo, Tinte 1.5 s                       | Las diez       | 5.8         |
| Péndulos    | Extremo, Umbral 15°                        | Cuatro         | 3.5         |
| Péndulos    | Extremo, Umbral -15°                       | Seis           | 4.8         |
| Carro       | Ruedas 3 y -3 m/s, Tiempo 2×               | Las diez       | 3.1         |
| Carro       | Ruedas 3 y 2.5, Relieve 0.5, Gravedad 25   | Las diez       | 0.1         |
| Cimática    | Fuerza 50 g, 80 Hz, Grosor 0.7, 2×, WebGPU | Cuatro         | 0.0         |
| Frasco      | Atracción 2.5, Estela 6, 2×                | Cuatro         | 0.1         |
| Atlas       | 12 gemelos, 2×, Aumento 256×               | Cuatro         | 0.0         |
| Cuerpos     | Tamaño 0.34 m, 2×, «Lanzar»                | Cuatro         | 0.7         |

Péndulos extremo pasa también en los otros niveles, mirado solo en Radiografía: su placa invertida da 3.4 % en bajo, 4.3 % en alto y 4.4 % en ultra.

En algunas corridas la gráfica llegó a 77-81 °C y la pantalla se miró a unos 75-90 cuadros por segundo en vez de 130-140.

### Lo que cuesta

Péndulos en la RTX 4050, sin esperar al refresco, la mejor de dos corridas, en milisegundos por cuadro:

| Nivel y pantalla | Sin freno | Con freno |
| ---------------- | --------- | --------- |
| Ultra, 1440×900  | 7.26      | 3.31      |
| Ultra, 1920×1080 | 10.64     | 5.83      |
| Alto, 1920×1080  | 3.56      | 4.61      |
| Medio, 1440×900  | 9.79      | 5.90      |
| Medio, 1920×1080 | 6.86      | 4.30      |
| Medio, 390×844   | 1.00      | 1.23      |

Estas cifras no sirven para decir cuánto cuesta el freno, ni que acelere nada: había otros programas usando el equipo, y la temperatura no se vigiló y pudo limitar la gráfica. Solo dicen que el costo no sobresale del ruido. Falta repetirlas con el equipo libre y frío. En la gráfica Intel, el nivel alto sí perdía cuadros con el promedio a resolución completa (76.1 a 59.6 por segundo en 1440×900, una corrida); con la versión final no se midió.

## Ultra en la RTX 4050 con el freno de destellos

Medido el 2026-12-26 con `node scripts/measure.mjs carpeta --lab=<laboratorio> --gpu=rtx --seconds=6`, una corrida, empezando con la gráfica a 65 °C o menos. Faltan Cuerpos y Frasco. La Intel no se volvió a medir.

| Laboratorio | 1440×900: cuadros/s, P99 (ms) | 1920×1080: cuadros/s, P99 (ms) | °C al terminar |
| ----------- | ----------------------------- | ------------------------------ | -------------- |
| Péndulos    | 139, 13.9                     | 132.4, 20.7                    | 70             |
| Carro       | 144, 7.2                      | 144, 7.3                       | 68             |
| Cimática    | 144, 7.1                      | 144, 7.1                       | 83             |
| Atlas       | 144, 7.1                      | 144, 7.1                       | 86             |

La media pasa de 60 cuadros por segundo en todos. Péndulos a 1920×1080 tuvo su 1 % más lento en unos 48.

## Sin comprobar

- Teléfonos reales: 390×844 es el tamaño emulado en el portátil, con densidad 1.
- Pantallas de 60 Hz: el automático solo se probó ahí con una pantalla simulada (`tests/quality.test.ts`).
- Firefox y Safari.
