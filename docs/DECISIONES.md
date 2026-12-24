# Decisiones

Una entrada por decisión que cueste deshacer. La más reciente arriba. Formato: qué, por qué, qué se descartó.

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
