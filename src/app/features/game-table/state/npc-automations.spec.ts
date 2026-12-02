import { TableEntry } from '../../../core/models/table-session.model';
import { WorldItem } from '../../../core/models/world-item.model';
import { npcAutomationsOf, toStoredAutomation, withAutomation, withoutAutomation } from './npc-automations';

const ability = (id: string, name = id): TableEntry => ({ id, kind: 'automation', name, createdAt: 0 });
const goblin: WorldItem = { id: 'goblin', type: 'npc', name: 'Goblin', parentId: null, createdAt: 0, updatedAt: 0, abilities: [ability('faca')] };
const ref = (id: string, worldNpcId?: string): TableEntry => ({ id, kind: 'npc', name: id, createdAt: 0, worldNpcId });
const npcOf = (e: TableEntry) => (e.worldNpcId === 'goblin' ? goblin : undefined);

describe('automações dos NPCs do bestiário', () => {
  it('viram ações do NPC-referência; NPC antigo (sem referência) não tem', () => {
    const list = npcAutomationsOf([ref('g1', 'goblin'), ref('velho')], npcOf);
    expect(list).toEqual([{ entry: { ...ability('faca'), ownerEntryId: 'g1' }, npcId: 'goblin' }]);
  });

  it('o mesmo NPC duas vezes na mesa: as automações ficam com a primeira referência', () => {
    const list = npcAutomationsOf([ref('g1', 'goblin'), ref('g2', 'goblin')], npcOf);
    expect(list.map((a) => a.entry.ownerEntryId)).toEqual(['g1']);
  });

  it('guardar tira o dono; incluir substitui pelo id; remover', () => {
    const stored = toStoredAutomation({ ...ability('x'), ownerEntryId: 'g1' });
    expect(stored).toEqual(ability('x'));
    expect(withAutomation([ability('a')], stored).map((a) => a.id)).toEqual(['a', 'x']);
    expect(withAutomation([ability('x', 'velha')], stored)[0].name).toBe('x');
    expect(withAutomation(undefined, stored)).toEqual([stored]);
    expect(withoutAutomation([ability('a'), stored], 'a')).toEqual([stored]);
  });
});
