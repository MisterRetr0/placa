# Neurociencia y disparadores

La idea que une este proyecto es el **umbral**: algo continuo cruza una línea y se vuelve un evento. Un péndulo cruza un ángulo y suena. Una neurona cruza un voltaje y dispara. Un estímulo cruza la atención de alguien y se siente.

Son tres cosas distintas que comparten forma. La suite permite conectarlas y mirar, sin afirmar que sean lo mismo.

## Tres niveles que no se mezclan

| Nivel         | Qué es                                | Cómo se presenta    |
| ------------- | ------------------------------------- | ------------------- |
| **Modelo**    | Ecuaciones con respuesta comprobable  | Con su prueba       |
| **Evidencia** | Lo que han medido estudios publicados | Con su fuente       |
| **Metáfora**  | Una conexión bonita para jugar        | Dicha como metáfora |

## Modelos

- **LIF:** la neurona se llena como un balde con un agujero y se vacía al disparar. Su frecuencia tiene fórmula exacta y la prueba la compara.
- **Kuramoto:** ritmos que se contagian. La sincronía aparece al pasar un acoplamiento crítico conocido.
- **STDP:** una conexión se fortalece si la neurona de origen dispara justo antes que la de destino. Se prueba contra la curva teórica.

## Disparadores sensoriales

Parte de la experiencia que buscamos, la de los videos satisfactorios y el ASMR, se ha estudiado, pero falta mucho por entender:

- Una [revisión de estudios con EEG y medidas fisiológicas](https://peerj.com/articles/17754) asocia los estímulos de ASMR con menor ritmo cardiaco y mayor conductancia de la piel, y pide más investigación sobre los mecanismos.
- Los disparadores [cambian mucho de una persona a otra](https://pmc.ncbi.nlm.nih.gov/articles/PMC6804593).
- Una [hipótesis reciente](https://www.frontiersin.org/articles/10.3389/fnbeh.2025.1688172) propone que ciertos sonidos cercanos hacen que el cerebro prediga un roce suave. Es una propuesta, no un consenso.

Consecuencia para el diseño: nada de una fórmula universal. Los disparadores se ofrecen como mandos (cercanía del sonido, ritmo, textura, brillo, regularidad) para que cada quien encuentre los suyos.

## El puente

El contrato vive en `@placa/core`, y `TriggerInput` de `@placa/neuro` lo recibe como voltaje en una red LIF:

```ts
interface Trigger {
  source: string; // quién cruzó: péndulo 7, rueda izquierda, grano...
  time: number; // s
  strength: number; // 0 a 1
}
```

La idea es que cualquier laboratorio pueda emitirlos, y que el sonido los reciba como notas y la placa como luz. Esa conexión en la suite es parte de la fase 4 y todavía no está hecha.

## Cuidados

- Máximo tres destellos por segundo en toda la suite.
- Sonidos de boca, susurros o masticación no entran por defecto: a algunas personas les resultan muy desagradables.
- No se recogen datos de quien usa la suite. Si un día se conecta un sensor, todo se queda en su equipo y se pide permiso antes.
- Nada de "cura", "terapia" ni "optimiza tu cerebro".
