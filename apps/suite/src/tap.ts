/**
 * Un toque no es un arrastre: el arrastre mueve la cámara y el toque es del laboratorio : )
 */
import { TAP_SLOP } from '@placa/render';

/** Llama `onTap` con la posición, en píxeles de CSS desde arriba a la izquierda. */
export function listenTaps(element: HTMLElement, onTap: (x: number, y: number) => void): void {
  const fingers = new Map<number, { x: number; y: number; still: boolean }>();
  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (event.isPrimary) fingers.clear(); // por si se soltó fuera y no nos enteramos
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, still: true });
    // Dos dedos son un pellizco, no dos toques.
    if (fingers.size > 1) for (const finger of fingers.values()) finger.still = false;
  });
  element.addEventListener('pointermove', (event) => {
    const finger = fingers.get(event.pointerId);
    if (finger && Math.hypot(event.clientX - finger.x, event.clientY - finger.y) >= TAP_SLOP) {
      finger.still = false;
    }
  });
  element.addEventListener('pointerup', (event) => {
    if (fingers.get(event.pointerId)?.still) onTap(event.offsetX, event.offsetY);
    fingers.delete(event.pointerId);
  });
  element.addEventListener('pointercancel', (event) => fingers.delete(event.pointerId));
}
