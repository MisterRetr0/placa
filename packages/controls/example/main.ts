/** Dos perillas, una elección, un interruptor y una lectura: un péndulo sin dibujo : ) */
import { createChoice, createKnob, createReadout, createSwitch } from '@placa/controls';

const period = createReadout({ label: 'Período (ángulo pequeño)', unit: 's' });

const length = createKnob({
  label: 'Longitud',
  min: 0.1,
  max: 3,
  step: 0.05,
  value: 1,
  unit: 'm',
  onChange: () => update(),
});

const gravity = createKnob({
  label: 'Gravedad',
  min: 1.6,
  max: 24.8,
  step: 0.1,
  value: 9.8,
  unit: 'm/s²',
  onChange: () => update(),
});

// La gravedad en m/s². La elección solo mueve la perilla :D
const place = createChoice({
  label: 'Lugar',
  options: [
    { id: '9.8', label: 'Tierra' },
    { id: '3.7', label: 'Marte' },
    { id: '1.6', label: 'Luna' },
  ],
  value: '9.8',
  onChange: (value) => {
    gravity.set(Number(value));
    update();
  },
});

/** T = 2π·√(L/g), válida solo para oscilaciones pequeñas :C */
function update(): void {
  period.set(2 * Math.PI * Math.sqrt(length.value / gravity.value));
}

// La app cambia de placa redefiniendo tres variables CSS :D
const plate = createSwitch({
  label: 'Placa de plata',
  value: false,
  onChange: (on) => {
    const style = document.documentElement.style;
    const colors = on ? ['#e9dfc4', '#2b211b', '#a8481f'] : ['#10262b', '#d9eee9', '#ff7d8e'];
    ['--placa-bg', '--placa-ink', '--placa-dye'].forEach((name, i) =>
      style.setProperty(name, colors[i]),
    );
  },
});

document.getElementById('knobs')?.append(length.element, gravity.element);
document.getElementById('switches')?.append(place.element, plate.element);
document.getElementById('readouts')?.append(period.element);
update();
