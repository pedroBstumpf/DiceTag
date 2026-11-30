import { GuildRank } from '../../../core/models/guild.model';
import { addMember, addRank, liveMembers, moveRank, removeMember, removeRank, updateMember, updateRank } from './guild-hierarchy';

const ranks = (): GuildRank[] => [
  { id: 'rei', title: 'Rei', members: [{ id: 'm1', entryId: 'heroi' }] },
  { id: 'soldados', title: 'Soldados', members: [{ id: 'm2', blobId: 'retrato', name: 'Guarda' }] },
];

describe('hierarquia da guilda', () => {
  it('nova linha vai para o fim, sem cargo nem cards', () => {
    expect(addRank(ranks(), 'nova').at(-1)).toEqual({ id: 'nova', title: '', members: [] });
  });

  it('renomeia o cargo e muda a legenda de um card', () => {
    expect(updateRank(ranks(), 'rei', 'Rainha')[0].title).toBe('Rainha');
    expect(updateMember(ranks(), 'soldados', 'm2', 'Sentinela')[1].members[0].name).toBe('Sentinela');
  });

  it('sobe e desce linhas, sem passar das pontas', () => {
    expect(moveRank(ranks(), 'soldados', -1).map((r) => r.id)).toEqual(['soldados', 'rei']);
    const same = ranks();
    expect(moveRank(same, 'rei', -1)).toBe(same);
    expect(moveRank(same, 'soldados', 1)).toBe(same);
  });

  it('até 7 cards por linha; a mesma ficha não se repete na linha', () => {
    let h = ranks();
    for (let i = 0; i < 10; i++) h = addMember(h, 'soldados', { id: `x${i}`, blobId: `b${i}` });
    expect(h[1].members).toHaveLength(7);
    const before = ranks();
    expect(addMember(before, 'rei', { id: 'dup', entryId: 'heroi' })).toBe(before);
  });

  it('tirar card ou linha devolve as imagens a apagar (só as de cards de imagem)', () => {
    expect(removeMember(ranks(), 'soldados', 'm2')).toEqual({ hierarchy: [ranks()[0], { ...ranks()[1], members: [] }], blobIds: ['retrato'] });
    expect(removeMember(ranks(), 'rei', 'm1').blobIds).toEqual([]);
    const removed = removeRank(ranks(), 'soldados');
    expect(removed.hierarchy.map((r) => r.id)).toEqual(['rei']);
    expect(removed.blobIds).toEqual(['retrato']);
  });

  it('ficha excluída some da linha na leitura', () => {
    expect(liveMembers(ranks()[0], new Set())).toEqual([]);
    expect(liveMembers(ranks()[0], new Set(['heroi']))).toHaveLength(1);
    expect(liveMembers(ranks()[1], new Set())).toHaveLength(1);
  });
});
