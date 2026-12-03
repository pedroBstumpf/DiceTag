import { describe, expect, it } from 'vitest';
import { presenceOf } from '../src/realtime/presence';

/** Lista de quem está na sala (mensagem `presence`). */
describe('presenceOf', () => {
  const ana = { userId: 'ana', userName: 'Ana', role: 'player' as const };
  const bruno = { userId: 'bruno', userName: 'bruno', role: 'player' as const };
  const mestre = { userId: 'gm', userName: 'Zeca', role: 'gm' as const };

  it('mestre primeiro, depois os jogadores por nome (sem diferenciar maiúsculas)', () => {
    expect(presenceOf([bruno, ana, mestre]).map((p) => p.userId)).toEqual(['gm', 'ana', 'bruno']);
  });

  it('a mesma conta em duas abas aparece uma vez', () => {
    expect(presenceOf([ana, ana, mestre])).toEqual([
      { userId: 'gm', name: 'Zeca', role: 'gm' },
      { userId: 'ana', name: 'Ana', role: 'player' },
    ]);
  });

  it('ping arredondado em 10 ms; com duas abas, o melhor; sem medida, ausente', () => {
    const people = presenceOf([{ ...ana, ping: 87 }, { ...ana, ping: 43 }, mestre, { ...bruno, ping: 2 }]);
    expect(people.map((p) => p.ping)).toEqual([undefined, 40, 0]);
    expect('ping' in people[0]).toBe(false);
  });

  it('sala vazia = lista vazia', () => {
    expect(presenceOf([])).toEqual([]);
  });
});
