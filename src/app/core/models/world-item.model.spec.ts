import { DEFAULT_STATUS_MAX, STATUS_BARS, defaultToken } from './table-session.model';
import { WorldItem, rebaseNpcItem } from './world-item.model';

/** NPC do bestiário com as barras de status cheias em `max`. */
function npc(max: number, statusBase?: number): WorldItem {
  const bars = STATUS_BARS.map((s) => ({ ...s, value: max, max }));
  return { id: 'g', type: 'npc', name: 'Goblin', parentId: null, createdAt: 0, updatedAt: 0, token: { ...defaultToken('npc'), bars }, statusBase };
}

describe('rebaseNpcItem (padrão 24 → 12 no bestiário)', () => {
  it('NPC antigo cheio em 24 passa para 12 e fica marcado', () => {
    const item = rebaseNpcItem(npc(24));
    expect(item.statusBase).toBe(DEFAULT_STATUS_MAX);
    expect(item.token?.bars.map((b) => b.max)).toEqual([12, 12, 12]);
  });

  it('NPC já marcado não muda (um 24 posto depois pelo mestre fica)', () => {
    const marked = npc(24, DEFAULT_STATUS_MAX);
    expect(rebaseNpcItem(marked)).toBe(marked);
  });

  it('outros itens ficam como estão', () => {
    const doc: WorldItem = { id: 'd', type: 'document', name: 'D', parentId: null, createdAt: 0, updatedAt: 0 };
    expect(rebaseNpcItem(doc)).toBe(doc);
  });
});
