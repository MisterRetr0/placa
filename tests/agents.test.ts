/** ¿De verdad aprenden? Aquí no vale "se ve bonito" : ) */
import { describe, expect, it } from 'vitest';
import { DrivingSchool, SignalGame, WalkerSchool } from '@placa/agents';
import { createRng } from '@placa/core';

const EARTH = { gravity: 9.81, friction: 0.9 };

describe('caminar', () => {
  it.each([2, 3, 4])('una criatura de %i pares mejora con las generaciones', (pairs) => {
    const school = new WalkerSchool(pairs, 24, 0.35, EARTH, 7);
    const t = performance.now();
    school.train(25);
    const [first] = school.history;
    console.info(
      `caminar, ${pairs} pares: ${first.toFixed(2)} m -> ${school.best.toFixed(2)} m en 25 generaciones (${((performance.now() - t) / 25).toFixed(0)} ms/gen)`,
    );
    expect(school.best).toBeGreaterThan(first * 1.5);
  });

  it('es reproducible con la misma semilla', () => {
    const run = () => {
      const s = new WalkerSchool(2, 8, 0.35, EARTH, 3);
      s.train(3);
      return s.history;
    };
    expect(run()).toEqual(run());
  });
});

describe('manejar', () => {
  it('completa una vuelta y generaliza a otra pista', () => {
    const school = new DrivingSchool(40, 0.3, { gravity: 9.81, grip: 0.9, topSpeed: 3 }, 3);
    const t = performance.now();
    school.train(25);
    console.info(
      `manejar: ${school.history[0].toFixed(2)} -> ${school.best.toFixed(2)} vueltas (${((performance.now() - t) / 25).toFixed(0)} ms/gen)`,
    );
    expect(school.best).toBeGreaterThan(1);
    school.changeTrack(8);
    school.train(1);
    console.info(`pista nueva sin reentrenar: ${school.best.toFixed(2)} vueltas`);
    expect(school.best).toBeGreaterThan(0.5);
  });
});

describe('comunicar', () => {
  it('dos agentes acuerdan un vocabulario', () => {
    const game = new SignalGame(6, 6, createRng(4));
    const start = game.accuracy;
    for (let i = 0; i < 20000; i++) game.play(0.3, 0);
    console.info(
      `lenguaje: ${(start * 100).toFixed(0)} % -> ${(game.accuracy * 100).toFixed(0)} % en 20 000 rondas`,
    );
    expect(game.accuracy).toBeGreaterThan(0.75);
  });

  it('con menos sonidos que ideas no puede superar el techo', () => {
    const game = new SignalGame(8, 4, createRng(4));
    for (let i = 0; i < 20000; i++) game.play(0.3, 0);
    expect(game.accuracy).toBeLessThan(game.ceiling(0) + 0.1);
  });
});
