import { pingLevel, pingText } from './ping';

describe('qualidade da conexão pelo ping', () => {
  it('verde abaixo de 100 ms, amarelo até 250 ms, vermelho acima', () => {
    expect(pingLevel(0)).toBe('good');
    expect(pingLevel(99)).toBe('good');
    expect(pingLevel(100)).toBe('fair');
    expect(pingLevel(249)).toBe('fair');
    expect(pingLevel(250)).toBe('poor');
    expect(pingLevel(5000)).toBe('poor');
  });

  it('sem medida (ou valor estranho) = desconhecido', () => {
    expect(pingLevel(undefined)).toBe('unknown');
    expect(pingLevel(Number.NaN)).toBe('unknown');
    expect(pingLevel(-1)).toBe('unknown');
  });

  it('texto da dica com o valor', () => {
    expect(pingText(40)).toBe('Conexão boa · 40 ms');
    expect(pingText(180)).toBe('Conexão instável · 180 ms');
    expect(pingText(undefined)).toBe('Medindo a conexão…');
  });
});
