/** El laboratorio de péndulos: que no pueda destellar ni aturdir : ) */
import { describe, expect, it } from 'vitest';
import {
  CAMERA,
  Glow,
  LAYOUT,
  MAX_PENDULUMS,
  NoteBudget,
} from '../apps/suite/src/labs/pendulos/rules.ts';

const FRAME = 1 / 60;

describe('péndulos: tinte sin destellos', () => {
  it('aunque cruce en cada cuadro, se enciende menos de tres veces por segundo', () => {
    const glow = new Glow();
    const starts: number[] = [];
    let before = 0;
    let rising = false;
    let jump = 0;
    for (let i = 0; i < 600; i++) {
      glow.trigger(i * FRAME);
      glow.advance(FRAME, 0.2);
      if (glow.level > before && !rising) starts.push(i * FRAME);
      rising = glow.level > before;
      jump = Math.max(jump, glow.level - before);
      before = glow.level;
    }
    for (const start of starts) {
      expect(starts.filter((t) => t >= start && t < start + 1).length).toBeLessThanOrEqual(3);
    }
    expect(starts.length).toBeGreaterThan(5);
    expect(jump).toBeLessThan(0.2); // entra en rampa, no de golpe
  });

  it('todo lo teñido junto es menor que el área que puede destellar (WCAG 2.3.1)', () => {
    // La referencia de WCAG: 341 × 256 px es el campo de 10° en 1024 × 768, y vale un 25 %.
    const safe = 0.25 * 341 * 256;
    const half = Math.tan((18 * Math.PI) / 180); // la cámara abre 36° en el lado corto
    const nearest = CAMERA.minDistance - LAYOUT.depth / 2;
    const radius = (LAYOUT.core * 768) / (2 * nearest * half);
    const all = MAX_PENDULUMS * Math.PI * radius ** 2;
    console.info(`péndulos teñidos a la vez, peor caso: ${all.toFixed(0)} de ${safe} px²`);
    expect(all).toBeLessThan(safe);
  });
});

describe('péndulos: cupo de notas', () => {
  it('limita las simultáneas y la frecuencia, y se recupera', () => {
    const budget = new NoteBudget(28, 6);
    const together = Array.from({ length: 32 }, () => budget.take(0)).filter(Boolean);
    expect(together).toHaveLength(6);
    let played = 0;
    for (let i = 1; i <= 600; i++) {
      for (let j = 0; j < 4; j++) if (budget.take(i * FRAME)) played++;
    }
    expect(played).toBeGreaterThan(270);
    expect(played).toBeLessThanOrEqual(286);
  });
});
