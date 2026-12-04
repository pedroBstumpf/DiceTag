import { defaultGuild } from '../../../core/models/guild.model';
import { TableEntry, TableState } from '../../../core/models/table-session.model';
import { guildPatchOf, patchGuild, setGuildMembers } from './guilds';
import { transferItem } from './inventory';
import { EMPTY_STATE } from './table-state';

const entry = (id: string, kind: TableEntry['kind'], extra: Partial<TableEntry> = {}): TableEntry => ({ id, kind, name: id, createdAt: 0, ...extra });
const table = (): TableState => ({
  ...EMPTY_STATE,
  entries: [
    entry('guilda', 'guild', { guild: { ...defaultGuild(), blobId: 'logo' } }),
    entry('heroi', 'character', { sheet: { ...defaultGuildlessSheet(), inventory: [{ id: 'i1', itemId: 'espada', quantity: 2 }] } }),
    entry('musica', 'sound'),
  ],
});
function defaultGuildlessSheet() {
  return { race: '', subrace: '', labels: [], relations: [], themes: [], inventory: [], notes: [], eiros: 0, studies: [] };
}
const guildOf = (s: TableState) => s.entries.find((e) => e.id === 'guilda')!.guild!;

describe('comandos da guilda', () => {
  it('patch por campo: duas alterações em campos diferentes não se apagam', () => {
    let s = patchGuild(table(), { entryId: 'guilda', patch: { eiros: 50 } });
    s = patchGuild(s, { entryId: 'guilda', patch: { relations: [{ id: 'r', name: 'Coroa', level: 2, description: '' }] } });
    expect(guildOf(s).eiros).toBe(50);
    expect(guildOf(s).relations).toHaveLength(1);
  });

  it('null apaga o campo (imagem); undefined vira null no envio', () => {
    expect(guildPatchOf({ blobId: undefined })).toEqual({ blobId: null });
    const s = patchGuild(table(), { entryId: 'guilda', patch: { blobId: null } });
    expect(guildOf(s).blobId).toBeUndefined();
  });

  it('guilda sem dados recebe os padrões', () => {
    const s = patchGuild({ ...EMPTY_STATE, entries: [entry('guilda', 'guild')] }, { entryId: 'guilda', patch: { eiros: 1 } });
    expect(guildOf(s).themes).toHaveLength(3);
    expect(guildOf(s).bars).toHaveLength(5);
  });

  it('listas por item: o membro de um cargo e o título de outro, ao mesmo tempo', () => {
    const ranks = [
      { id: 'topo', title: 'Mestre', members: [] },
      { id: 'base', title: 'Aprendizes', members: [] },
    ];
    let s = patchGuild(table(), { entryId: 'guilda', patch: { hierarchy: ranks } });
    s = patchGuild(s, { entryId: 'guilda', patch: {}, lists: { hierarchy: { edit: [{ id: 'topo', lists: { members: { add: [{ id: 'm', entryId: 'heroi' }] } } }] } } });
    s = patchGuild(s, { entryId: 'guilda', patch: {}, lists: { hierarchy: { edit: [{ id: 'base', set: { title: 'Novatos' } }] } } });
    expect(guildOf(s).hierarchy).toEqual([
      { id: 'topo', title: 'Mestre', members: [{ id: 'm', entryId: 'heroi' }] },
      { id: 'base', title: 'Novatos', members: [] },
    ]);
  });

  it('sem efeito: patch vazio, entrada que não é guilda ou inexistente', () => {
    const s = table();
    expect(patchGuild(s, { entryId: 'guilda', patch: {} })).toBe(s);
    expect(patchGuild(s, { entryId: 'guilda', patch: {}, lists: {} })).toBe(s);
    expect(patchGuild(s, { entryId: 'heroi', patch: { eiros: 1 } })).toBe(s);
    expect(patchGuild(s, { entryId: 'nada', patch: { eiros: 1 } })).toBe(s);
  });

  it('membros: valor final, sem repetir; só em guildas', () => {
    const s = setGuildMembers(table(), { entryId: 'guilda', userIds: ['ana', 'bia', 'ana'] });
    expect(s.entries.find((e) => e.id === 'guilda')?.memberUserIds).toEqual(['ana', 'bia']);
    const none = setGuildMembers(s, { entryId: 'guilda', userIds: [] });
    expect(none.entries.find((e) => e.id === 'guilda')?.memberUserIds).toBeUndefined();
    const t = table();
    expect(setGuildMembers(t, { entryId: 'heroi', userIds: ['ana'] })).toBe(t);
  });

  it('itens: personagem dá à guilda e a guilda devolve', () => {
    let s = transferItem(table(), { fromId: 'heroi', inventoryId: 'i1', toId: 'guilda', newEntryId: 'g1' });
    expect(guildOf(s).inventory).toEqual([{ id: 'g1', itemId: 'espada' }]);
    expect(guildOf(s).blobId).toBe('logo');
    s = transferItem(s, { fromId: 'guilda', inventoryId: 'g1', toId: 'heroi', newEntryId: 'x' });
    expect(guildOf(s).inventory).toEqual([]);
    expect(s.entries.find((e) => e.id === 'heroi')?.sheet?.inventory[0].quantity).toBe(2);
  });
});
