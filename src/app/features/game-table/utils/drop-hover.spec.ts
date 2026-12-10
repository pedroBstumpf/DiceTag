import { DROP_HOVER_MIN_SCALE, DROP_HOVER_SCREEN_PX, hoverScale } from './drop-hover';

describe('ampliação do item no chão (mouse em cima)', () => {
  it('item pequeno na tela cresce até o tamanho legível', () => {
    expect(hoverScale(30) * 30).toBeCloseTo(DROP_HOVER_SCREEN_PX);
    expect(hoverScale(60)).toBe(3);
  });

  it('item já grande na tela cresce só o mínimo', () => {
    expect(hoverScale(150)).toBe(DROP_HOVER_MIN_SCALE);
    expect(hoverScale(400)).toBe(DROP_HOVER_MIN_SCALE);
  });

  it('tamanho inválido usa o mínimo', () => {
    expect(hoverScale(0)).toBe(DROP_HOVER_MIN_SCALE);
    expect(hoverScale(Number.NaN)).toBe(DROP_HOVER_MIN_SCALE);
  });
});
