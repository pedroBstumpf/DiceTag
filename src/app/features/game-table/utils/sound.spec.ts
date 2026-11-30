import { clampSeek, formatTrackTime, trackOffset } from './sound';

describe('avançar e voltar', () => {
  it('o ponto pedido fica entre 0 e um pouco antes do fim', () => {
    expect(clampSeek(30, 60)).toBe(30);
    expect(clampSeek(-5, 60)).toBe(0);
    expect(clampSeek(60, 60)).toBe(59.75);
    expect(clampSeek(Number.NaN, 60)).toBe(0);
  });

  it('duração desconhecida só não deixa negativo', () => {
    expect(clampSeek(90, Number.NaN)).toBe(90);
    expect(clampSeek(-1, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('tempo como texto', () => {
    expect(formatTrackTime(0)).toBe('0:00');
    expect(formatTrackTime(5.9)).toBe('0:05');
    expect(formatTrackTime(195)).toBe('3:15');
    expect(formatTrackTime(3723)).toBe('1:02:03');
    expect(formatTrackTime(Number.NaN)).toBe('–:––');
  });
});

describe('trackOffset', () => {
  it('quem acabou de receber o comando começa do início', () => {
    expect(trackOffset(100, 60, true)).toBe(0);
  });

  it('relógio atrasado (tempo negativo) não vira ponto negativo', () => {
    expect(trackOffset(-5000, 60, true)).toBe(0);
  });

  it('com repetição, dá a volta na faixa', () => {
    expect(trackOffset(70_000, 60, true)).toBe(10);
  });

  it('sem repetição: entra no ponto certo e, se já acabou, não toca', () => {
    expect(trackOffset(10_000, 60, false)).toBe(10);
    expect(trackOffset(60_000, 60, false)).toBeNull();
  });

  it('duração desconhecida começa do início', () => {
    expect(trackOffset(10_000, Number.NaN, false)).toBe(0);
    expect(trackOffset(10_000, Number.POSITIVE_INFINITY, true)).toBe(0);
    expect(trackOffset(10_000, 0, true)).toBe(0);
  });
});
