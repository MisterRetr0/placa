# Placa

Simulaciones abiertas de física, agentes que aprenden y neurociencia. Por amor al arte, con ayuda de la ciencia :D

Placa está hecha de piezas sueltas. Puedes usar la suite completa o llevarte un solo modelo para tu propio simulador, tu clase o tu investigación.

> Estado: los modelos funcionan y están probados. La suite ya tiene su catálogo, laboratorios de péndulos, atlas del caos, carro, cimática y cuerpos, y una demostración; los demás laboratorios vienen después.

## Probarla

:C Las luces que parpadean pueden hacer daño. Los destellos generales ya quedan bajo el tope en las [mediciones](docs/RENDIMIENTO.md#destellos-en-los-seis-laboratorios), pero el destello rojo saturado todavía no se ha medido. Si tienes epilepsia fotosensible, no uses Placa aún.

```bash
git clone https://github.com/misterretr0/placa.git
cd placa
npm install
npm run check
```

Para abrir la suite en el navegador: `npm run dev` y entra a la dirección que imprime (normalmente <http://localhost:5173>).

## Llevarse una pieza

Cada paquete corre en Node o en el navegador, sin pantalla ni sonido.

```js
import { createRng, sweep, toCsv } from '@placa/core';
import { Kuramoto } from '@placa/neuro';

// ¿Cuánto acoplamiento hace falta para que 2000 ritmos se sincronicen? :o
const rows = sweep({
  grid: { coupling: [0, 1, 2, 3, 4] },
  create: ({ coupling }) => new Kuramoto(2000, coupling, 1, createRng(1)),
  dt: 0.02,
  steps: 3000,
});
console.log(toCsv(rows));
```

Ese ejemplo está en `examples/`: `npm run -s example:sync > sincronia.csv`.

Los paquetes aún no están en npm. Mientras tanto, clona el repo o copia el archivo que necesites: la licencia lo permite.

## Paquetes

| Paquete           | Qué trae                                                       |
| ----------------- | -------------------------------------------------------------- |
| `@placa/core`     | Azar reproducible, paso fijo, contrato común y barridos a CSV  |
| `@placa/physics`  | Péndulos, carro, cuerpos y choques, Chladni, Schrödinger       |
| `@placa/agents`   | Caminar, manejar y comunicarse, con neuroevolución y refuerzo  |
| `@placa/neuro`    | Neuronas de integración y disparo, y osciladores acoplados     |
| `@placa/render`   | Escena Three.js, cuerpos, estelas, placas y niveles de calidad |
| `@placa/sound`    | Notas percutidas, voces y escalas, sintetizadas con Web Audio  |
| `@placa/controls` | Perillas, interruptores y lecturas accesibles                  |

Las medidas de rendimiento de la suite están en [docs/RENDIMIENTO.md](docs/RENDIMIENTO.md).

## Qué tan ciertas son

Cada modelo se compara con algo conocido, y las pruebas corren en cada cambio.

| Modelo               | Comprobación                       | Resultado                      |
| -------------------- | ---------------------------------- | ------------------------------ |
| Péndulos             | Energía sin fricción, 60 s         | Deriva de 8 × 10⁻⁹             |
| Péndulo doble        | Energía en régimen caótico, 30 s   | Deriva de 4 × 10⁻¹⁰            |
| Mapa del Atlas       | Energía media, 20 s a 1/240 s      | Deriva de 1 × 10⁻⁴ J/kg de 29  |
| Carro en suelo ideal | Giro contra cinemática diferencial | 0.4286 y 0.4286 rad/s          |
| Cuerpos (Rapier)     | Caída libre de 1 s                 | 4.915 y 4.905 m                |
| Cuerpos (Rapier)     | Momento en un choque sin gravedad  | Cambia menos de 1 en 100 000   |
| Schrödinger 2D       | Probabilidad total                 | Error máximo de 3 %            |
| Doble rendija        | Visibilidad de franjas             | 0.96; espiando las rendijas, 0 |
| Neurona LIF          | Frecuencia contra fórmula, 25 mV   | 49.2 y 49.2 Hz                 |
| Kuramoto             | Coherencia contra teoría, K = 4    | 0.703 y 0.707                  |

El 3 % de Schrödinger es una oscilación propia del método, no una pérdida acumulada. Las frecuencias de Chladni son aproximadas y las propiedades de los suelos son valores típicos. Cada archivo explica sus límites.

## Aprender y participar

- [docs/APRENDER.md](docs/APRENDER.md): las matemáticas y la física, en orden y con experimentos.
- [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md): cómo encajan las piezas y cómo hacer la tuya.
- [CONTRIBUTING.md](CONTRIBUTING.md): cómo proponer un cambio o un laboratorio.

Licencia [MIT](LICENSE).
