# @placa/controls

Perillas, interruptores, elecciones y lecturas en DOM puro. Funcionan con ratón, dedo, teclado y lector de pantalla.

```ts
import { createKnob, createReadout, createSwitch } from '@placa/controls';

const period = createReadout({ label: 'Período', unit: 's' });

const length = createKnob({
  label: 'Longitud',
  min: 0.1,
  max: 3,
  step: 0.05,
  value: 1,
  unit: 'm',
  // Solo ángulos pequeños: T = 2π·√(L/g) : )
  onChange: (meters) => period.set(2 * Math.PI * Math.sqrt(meters / 9.81)),
});

const running = createSwitch({ label: 'En marcha', value: true, onChange: console.log });

document.body.append(length.element, running.element, period.element);
```

## Qué devuelve cada uno

| Función         | Devuelve                             | Nota                                    |
| --------------- | ------------------------------------ | --------------------------------------- |
| `createKnob`    | `element`, `value`, `set`, `dispose` | `onChange` no se dispara al usar `set`  |
| `createSwitch`  | `element`, `value`, `set`, `dispose` | Es un checkbox real con `role="switch"` |
| `createChoice`  | `element`, `value`, `set`, `dispose` | Es un `<select>` nativo con etiqueta    |
| `createReadout` | `element`, `set`, `dispose`          | Sin `format`, muestra dos decimales     |

```ts
import { createChoice } from '@placa/controls';

const scale = createChoice({
  label: 'Escala',
  options: [
    { id: 'major', label: 'Mayor' },
    { id: 'minor', label: 'Menor' },
  ],
  value: 'major',
  onChange: console.log,
});
document.body.append(scale.element);
```

La perilla se arrastra hacia arriba o a la derecha para subir. Debajo tiene un control de rango: flechas, Inicio y Fin funcionan.

La lectura no anuncia cada cambio al lector de pantalla, a propósito: cambia en cada cuadro.

## Colores

Los estilos se ponen solos. Para cambiar de placa, redefine tres variables CSS:

```css
:root {
  --placa-bg: #e9dfc4;
  --placa-ink: #2b211b;
  --placa-dye: #a8481f;
}
```

## Ejemplo

```bash
npm run example:controls
```
