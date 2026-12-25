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

## Sin comprobar

- Teléfonos reales: 390×844 es el tamaño emulado en el portátil, con densidad 1.
- Pantallas de 60 Hz: el automático solo se probó ahí con una pantalla simulada (`tests/quality.test.ts`).
- Firefox y Safari.
