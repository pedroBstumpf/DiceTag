import { TableEntry, withStatusBars } from '../../../core/models/table-session.model';
import {
  FULL_ACCESS,
  NO_ACCESS,
  Viewer,
  canEdit,
  canEditStatusMax,
  canEditTableItem,
  canSeeLoreItem,
  controlsNpc,
  isGuildMember,
  ownsCharacter,
  sheetAccess,
  sheetEditNoticeVisible,
} from './permissions';

const gm: Viewer = { role: 'gm', userId: 'mestre' };
const ana: Viewer = { role: 'player', userId: 'ana' };
const bia: Viewer = { role: 'player', userId: 'bia' };
const entry = (kind: TableEntry['kind'], extra: Partial<TableEntry> = {}): TableEntry => ({
  id: 'e',
  kind,
  name: 'e',
  createdAt: 0,
  ...extra,
});
const alive = withStatusBars([]);
const down = alive.map((b, i) => (i === 0 ? { ...b, value: 0 } : b));

describe('permissões: fichas', () => {
  it('mestre edita tudo; jogador edita personagens; NPC só quem controla', () => {
    const npc = entry('npc', { controllerUserId: 'ana' });
    expect(canEdit(npc, gm)).toBe(true);
    expect(canEdit(npc, ana)).toBe(true);
    expect(canEdit(npc, bia)).toBe(false);
    expect(controlsNpc(npc, bia)).toBe(false);
    expect(canEdit(entry('character', { ownerUserId: 'ana' }), bia)).toBe(true);
  });

  it('guilda: mestre e membros editam e veem tudo; os outros, nada (mesa local: qualquer um)', () => {
    const guild = entry('guild', { memberUserIds: ['ana'] });
    const online = (v: Viewer): Viewer => ({ ...v, shared: true });
    expect(isGuildMember(guild, ana)).toBe(true);
    expect(isGuildMember(guild, bia)).toBe(false);
    expect(canEdit(guild, online(gm))).toBe(true);
    expect(canEdit(guild, online(ana))).toBe(true);
    expect(canEdit(guild, online(bia))).toBe(false);
    expect(canEdit(guild, bia)).toBe(true);
    expect(sheetAccess(online(ana), { entry: guild, bars: [] })).toEqual(FULL_ACCESS);
    expect(sheetAccess(online(bia), { entry: guild, bars: [] })).toEqual(NO_ACCESS);
    expect(sheetEditNoticeVisible(online(ana), online(bia), { entry: guild, bars: [] })).toBe(false);
    expect(sheetEditNoticeVisible(online(ana), online(gm), { entry: guild, bars: [] })).toBe(true);
  });

  it('personagem sem dono é de qualquer conta', () => {
    expect(ownsCharacter(entry('character'), bia)).toBe(true);
    expect(ownsCharacter(entry('character', { ownerUserId: 'ana' }), bia)).toBe(false);
  });

  it('ficha base de NPC: só quem edita', () => {
    expect(sheetAccess(gm, { entry: entry('npc'), bars: alive })).toEqual(FULL_ACCESS);
    expect(sheetAccess(ana, { entry: entry('npc'), bars: alive })).toEqual(NO_ACCESS);
    expect(sheetAccess(ana, null)).toEqual(NO_ACCESS);
  });

  it('token de NPC: o jogador vê o que o mestre liberou, e o inventário de um token derrotado', () => {
    const npc = entry('npc');
    const token = { id: 't', entryId: 'e', x: 0, y: 0 };
    expect(sheetAccess(ana, { entry: npc, bars: alive }, { ...token, sheetPublic: true })).toEqual({
      edit: false,
      sheet: true,
      inventory: false,
    });
    expect(sheetAccess(ana, { entry: npc, bars: down }, token)).toEqual({ edit: false, sheet: false, inventory: true });
  });

  it('máximo das barras de status: só o mestre edita à mão', () => {
    expect(canEditStatusMax(gm)).toBe(true);
    expect(canEditStatusMax(ana)).toBe(false);
  });

  it('fora da mesa (sem entrada) a ficha é editável', () => {
    expect(sheetAccess(ana, { bars: alive })).toEqual(FULL_ACCESS);
  });
});

describe('permissões: lore e itens da mesa', () => {
  // Árvore do mundo: aberta/{a, sub/{b}} · fechada/{f} · solto (na raiz)
  const parents: Record<string, string | null> = { aberta: null, a: 'aberta', sub: 'aberta', b: 'sub', fechada: null, f: 'fechada', solto: null };
  const parentOf = (id: string) => parents[id];
  const revealed = new Set(['aberta']);

  it('jogador vê a pasta revelada e tudo dentro dela (subpastas também); mestre vê tudo', () => {
    expect(canSeeLoreItem(revealed, parentOf, 'aberta', false, ana)).toBe(true);
    expect(canSeeLoreItem(revealed, parentOf, 'a', false, ana)).toBe(true);
    expect(canSeeLoreItem(revealed, parentOf, 'b', false, ana)).toBe(true);
    expect(canSeeLoreItem(revealed, parentOf, 'f', false, ana)).toBe(false);
    expect(canSeeLoreItem(revealed, parentOf, 'solto', false, ana)).toBe(false);
    expect(canSeeLoreItem(revealed, parentOf, 'f', false, gm)).toBe(true);
  });

  it('pasta dentro de pasta escondida pode ser revelada sozinha', () => {
    const sub = new Set(['sub']);
    expect(canSeeLoreItem(sub, parentOf, 'b', false, ana)).toBe(true);
    expect(canSeeLoreItem(sub, parentOf, 'a', false, ana)).toBe(false);
  });

  it('ciclo nos dados (pasta pai dela mesma) não trava', () => {
    const loop = (id: string) => (id === 'x' ? 'y' : 'x');
    expect(canSeeLoreItem(new Set(), loop, 'x', false, ana)).toBe(false);
  });

  it('itens criados na mesa ficam à vista de todos', () => {
    expect(canSeeLoreItem(new Set(), parentOf, 'novo', true, ana)).toBe(true);
  });

  it('item da mesa: quem criou e o mestre editam', () => {
    const item = { id: 'x', name: 'x', createdAt: 0, ownerUserId: 'ana' };
    expect(canEditTableItem(item, ana)).toBe(true);
    expect(canEditTableItem(item, bia)).toBe(false);
    expect(canEditTableItem(item, gm)).toBe(true);
    expect(canEditTableItem(undefined, gm)).toBe(false);
  });

  describe('mesa online (várias contas)', () => {
    const shared = { role: 'player' as const, userId: 'u1', shared: true };
    const own = { id: 'a', kind: 'character' as const, name: 'A', createdAt: 0, ownerUserId: 'u1' };
    const other = { ...own, id: 'b', ownerUserId: 'u2' };

    it('o personagem de outro jogador é só leitura', () => {
      expect(canEdit(own, shared)).toBe(true);
      expect(canEdit(other, shared)).toBe(false);
      expect(sheetAccess(shared, { entry: other, bars: [] })).toEqual({ edit: false, sheet: true, inventory: true });
    });

    it('na mesa local os personagens continuam livres', () => {
      expect(canEdit(other, { role: 'player', userId: 'u1' })).toBe(true);
    });

    describe('aviso "editando esta ficha"', () => {
      const u2 = { role: 'player' as const, userId: 'u2', shared: true };
      const master = { ...gm, shared: true };
      const npc = { id: 'n', kind: 'npc' as const, name: 'Goblin', createdAt: 0 };

      it('quem edita avisa a quem pode abrir a ficha', () => {
        expect(sheetEditNoticeVisible(shared, master, { entry: own, bars: [] })).toBe(true);
        expect(sheetEditNoticeVisible(shared, u2, { entry: own, bars: [] })).toBe(true); // só leitura também vê
        expect(sheetEditNoticeVisible(master, shared, { entry: own, bars: [] })).toBe(true);
      });

      it('quem não edita a ficha não avisa', () => {
        expect(sheetEditNoticeVisible(u2, master, { entry: own, bars: [] })).toBe(false);
        expect(sheetEditNoticeVisible(shared, master, null)).toBe(false);
      });

      it('NPC do mestre: o jogador só recebe se o token liberou a ficha ou o inventário', () => {
        expect(sheetEditNoticeVisible(master, shared, { entry: npc, bars: alive })).toBe(false);
        const token = { id: 't', entryId: 'n', x: 0, y: 0 };
        expect(sheetEditNoticeVisible(master, shared, { entry: npc, bars: alive }, token)).toBe(false);
        expect(sheetEditNoticeVisible(master, shared, { entry: npc, bars: alive }, { ...token, sheetPublic: true })).toBe(true);
      });
    });
  });
});
