import { canStep, stepLevel } from './level-step';

describe('passo de nível do losango', () => {
  it('sobe e desce 1, dentro de 1 a max', () => {
    expect(stepLevel(3, 1, false, 6)).toBe(4);
    expect(stepLevel(3, -1, false, 6)).toBe(2);
    expect(stepLevel(6, 1, false, 6)).toBe(6);
    expect(stepLevel(1, -1, false, 6)).toBe(1);
  });

  it('no defeito, subir aumenta o tamanho (−2 → −3)', () => {
    expect(stepLevel(-2, 1, true, 6)).toBe(-3);
    expect(stepLevel(-2, -1, true, 6)).toBe(-1);
    expect(stepLevel(-1, -1, true, 6)).toBe(-1);
    expect(stepLevel(-6, 1, true, 6)).toBe(-6);
  });

  it('valor antigo fora do intervalo volta ao intervalo', () => {
    expect(stepLevel(0, 1, false, 6)).toBe(1);
    expect(stepLevel(0, 1, true, 6)).toBe(-1);
    expect(stepLevel(9, -1, false, 6)).toBe(6);
  });

  it('canStep diz se a metade responde', () => {
    expect(canStep(6, 1, 6)).toBe(false);
    expect(canStep(5, 1, 6)).toBe(true);
    expect(canStep(1, -1, 6)).toBe(false);
    expect(canStep(-6, 1, 6)).toBe(false);
    expect(canStep(-2, -1, 6)).toBe(true);
  });
});
