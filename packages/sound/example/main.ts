/** Una escala para golpear, una voz que se sostiene y un botón de silencio : ) */
import { createSoundEngine, noteFrequency, type Voice } from '@placa/sound';

const ROOT = 220; // Hz, la nota la3
const sound = createSoundEngine();

const button = (id: string) => document.getElementById(id) as HTMLButtonElement;
const note = (degree: number) => noteFrequency('pentatonic', degree, ROOT);

/** Cada botón despierta el audio: el clic es el gesto que el navegador pide. */
const onPress = (target: HTMLButtonElement, action: () => void) =>
  target.addEventListener('click', () => void sound.resume().then((ok) => ok && action()));

for (let degree = 0; degree < 10; degree++) {
  const key = document.createElement('button');
  key.type = 'button';
  key.textContent = `Nota ${degree + 1}`;
  onPress(key, () => sound.strike({ frequency: note(degree), velocity: 0.8 }));
  document.getElementById('notes')?.append(key);
}

onPress(button('burst'), () => {
  for (let i = 0; i < 200; i++) sound.strike({ frequency: note(i % 15), velocity: 1 });
});

let drone: Voice | undefined;
const pitch = document.getElementById('pitch') as HTMLInputElement;
const droneButton = button('drone');

onPress(droneButton, () => {
  if (drone) {
    drone.stop();
    drone = undefined;
  } else {
    drone = sound.voice({ frequency: note(Number(pitch.value)), level: 0.6 });
  }
  droneButton.setAttribute('aria-pressed', String(drone !== undefined));
});
pitch.addEventListener('input', () => drone?.set(note(Number(pitch.value)), 0.6));

const mute = button('mute');
mute.addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  mute.setAttribute('aria-pressed', String(sound.muted));
  mute.textContent = sound.muted ? 'Silenciado' : 'Silenciar';
});
