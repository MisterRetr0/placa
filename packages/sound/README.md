# @placa/sound

Sonido sintetizado con Web Audio: notas percutidas, voces continuas, escalas y un limitador. No usa archivos de audio.

```ts
import { createSoundEngine, noteFrequency } from '@placa/sound';

const sound = createSoundEngine();

// El navegador solo deja sonar tras un gesto de la persona : )
document.addEventListener('click', async () => {
  if (!(await sound.resume())) return;
  const frequency = noteFrequency('pentatonic', 2, 220); // Hz
  sound.strike({ frequency, velocity: 0.8 });
});
```

## El motor

| Miembro                       | Qué hace                                             |
| ----------------------------- | ---------------------------------------------------- |
| `resume()`                    | Arranca el audio. Devuelve si quedó andando          |
| `strike({ frequency, ... })`  | Nota percutida. `velocity` va de 0 a 1               |
| `voice({ frequency, level })` | Voz continua, con `set(frequency, level)` y `stop()` |
| `muted`, `setMuted(value)`    | Silencio. Deja siempre a la vista un botón para esto |
| `activeCount`                 | Golpes y voces vivos                                 |
| `dispose()`                   | Suelta todo                                          |

Antes de `resume()` los golpes se descartan y las voces esperan.

Por defecto suenan hasta 32 golpes y 16 voces a la vez: uno nuevo corta el más antiguo.

## Limitador

La salida pasa por un compresor y un techo duro menor que 1. En Chrome, con `OfflineAudioContext` y techo 0.89, 200 golpes simultáneos dieron un pico de 0.860.

## Escalas

`major`, `minor`, `harmonicMinor`, `pentatonic`, `minorPentatonic`, `dorian` y `chromatic`, en temperamento igual. También se puede pasar una lista propia de semitonos.

## Ejemplo

```bash
npm run example:sound
```
