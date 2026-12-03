import { QUICKBAR_COUNT, QUICKBAR_SLOTS, QuickbarRef, TableEntry, TableState } from '../../../core/models/table-session.model';
import { addedRefs, canPinToQuickbar, normalizeQuickbars, ownQuickbars, sameRef, setQuickbar } from './quickbar';
import { normalizeState } from './table-state';
import { Viewer } from './permissions';

const entry = (id: string, kind: TableEntry['kind'], extra: Partial<TableEntry> = {}): TableEntry => ({ id, kind, name: id, createdAt: 0, ...extra });

const state = (): TableState => ({
  scenes: [],
  activeSceneId: null,
  entries: [
    entry('heroi', 'character', { ownerUserId: 'ana' }),
    entry('outro', 'character', { ownerUserId: 'bia' }),
    entry('lobo', 'npc', { controllerUserId: 'ana' }),
    entry('orc', 'npc'),
    entry('guilda', 'guild', { memberUserIds: ['ana'] }),
    entry('guilda-alheia', 'guild', { memberUserIds: ['bia'] }),
    entry('golpe', 'automation', { ownerEntryId: 'heroi' }),
    entry('mordida', 'automation', { ownerEntryId: 'lobo' }),
    entry('alheia', 'automation', { ownerEntryId: 'outro' }),
    entry('geral', 'automation'),
    entry('chuva', 'sound'),
  ],
  items: [{ id: 'mapa', name: 'Mapa', createdAt: 0 }],
});

const ana: Viewer = { role: 'player', userId: 'ana' };
const gm: Viewer = { role: 'gm', userId: 'mestre' };
const ref = (kind: 'entry' | 'lore' | 'tableItem', id: string): QuickbarRef => ({ kind, id });
const fx: QuickbarRef = { kind: 'fx', fx: { kind: 'fireball', color: '#ff0000' } };

describe('comando setQuickbar', () => {
  it('grava a barra da conta e cria as outras vazias', () => {
    const s = setQuickbar(state(), { userId: 'ana', bar: 2, slots: [ref('entry', 'golpe'), null, fx] });
    const bars = s.quickbars?.['ana'];
    expect(bars).toHaveLength(QUICKBAR_COUNT);
    expect(bars?.every((b) => b.length === QUICKBAR_SLOTS)).toBe(true);
    expect(bars?.[2].slice(0, 3)).toEqual([ref('entry', 'golpe'), null, fx]);
    expect(bars?.[0].every((slot) => slot === null)).toBe(true);
  });

  it('barra igual devolve o mesmo estado; outras contas não mudam', () => {
    const a = setQuickbar(state(), { userId: 'ana', bar: 0, slots: [fx] });
    expect(setQuickbar(a, { userId: 'ana', bar: 0, slots: [fx] })).toBe(a);
    const b = setQuickbar(a, { userId: 'bia', bar: 1, slots: [ref('lore', 'x')] });
    expect(b.quickbars?.['ana']).toBe(a.quickbars?.['ana']);
  });

  it('barra fora da faixa ou sem conta não muda nada', () => {
    const s = state();
    expect(setQuickbar(s, { userId: 'ana', bar: QUICKBAR_COUNT, slots: [fx] })).toBe(s);
    expect(setQuickbar(s, { userId: 'ana', bar: -1, slots: [fx] })).toBe(s);
    expect(setQuickbar(s, { userId: '', bar: 0, slots: [fx] })).toBe(s);
  });

  it('corta espaços a mais', () => {
    const slots = Array.from({ length: 15 }, () => fx);
    expect(setQuickbar(state(), { userId: 'ana', bar: 0, slots }).quickbars?.['ana'][0]).toHaveLength(QUICKBAR_SLOTS);
  });

  it('primeira gravação de uma barra vazia também cria as barras', () => {
    const s = setQuickbar(state(), { userId: 'ana', bar: 0, slots: [] });
    expect(s.quickbars?.['ana']).toHaveLength(QUICKBAR_COUNT);
  });
});

describe('normalizeQuickbars', () => {
  it('corrige formas estragadas e descarta referências inválidas', () => {
    const raw = { ana: [[fx, { kind: 'entry' }, { kind: 'fx', fx: { kind: 'nada', color: '#fff' } }, ref('lore', 'x')]], bia: 'x' };
    const out = normalizeQuickbars(raw);
    expect(Object.keys(out)).toEqual(['ana']);
    expect(out['ana']).toHaveLength(QUICKBAR_COUNT);
    expect(out['ana'][0].slice(0, 4)).toEqual([fx, null, null, ref('lore', 'x')]);
  });

  it('chaves reservadas (mesa importada maliciosa) são descartadas, sem mexer no protótipo', () => {
    const raw = JSON.parse('{"__proto__": [[{"kind":"lore","id":"x"}]], "constructor": [[]], "ana": [[]]}') as unknown;
    const out = normalizeQuickbars(raw);
    expect(Object.keys(out)).toEqual(['ana']);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(setQuickbar(state(), { userId: '__proto__', bar: 0, slots: [fx] }).quickbars).toBeUndefined();
  });

  it('mesa antiga abre sem quickbars; com quickbars, normaliza', () => {
    expect(normalizeState(state()).quickbars).toBeUndefined();
    const s = normalizeState({ ...state(), quickbars: { ana: [] } });
    expect(s.quickbars?.['ana']).toHaveLength(QUICKBAR_COUNT);
  });
});

describe('sameRef e addedRefs', () => {
  it('compara por tipo e id, e efeitos por forma e cor', () => {
    expect(sameRef(ref('entry', 'a'), ref('entry', 'a'))).toBe(true);
    expect(sameRef(ref('entry', 'a'), ref('lore', 'a'))).toBe(false);
    expect(sameRef(fx, { kind: 'fx', fx: { kind: 'fireball', color: '#00ff00' } })).toBe(false);
    expect(sameRef(null, null)).toBe(true);
  });

  it('só o que não estava na barra salva conta como novo', () => {
    expect(addedRefs([ref('entry', 'a'), null], [null, ref('entry', 'a'), fx])).toEqual([fx]);
    expect(addedRefs(undefined, [fx])).toEqual([fx]);
  });
});

describe('canPinToQuickbar', () => {
  const lore = (id: string) => id === 'revelado';

  it('o mestre põe qualquer coisa', () => {
    for (const r of [ref('entry', 'chuva'), ref('entry', 'geral'), ref('lore', 'secreto'), fx]) {
      expect(canPinToQuickbar(r, state(), gm, lore)).toBe(true);
    }
  });

  it('jogador: fichas presentes, guilda só de membro', () => {
    expect(canPinToQuickbar(ref('entry', 'heroi'), state(), ana, lore)).toBe(true);
    expect(canPinToQuickbar(ref('entry', 'orc'), state(), ana, lore)).toBe(true);
    expect(canPinToQuickbar(ref('entry', 'guilda'), state(), ana, lore)).toBe(true);
    expect(canPinToQuickbar(ref('entry', 'guilda-alheia'), state(), ana, lore)).toBe(false);
    expect(canPinToQuickbar(ref('entry', 'sumiu'), state(), ana, lore)).toBe(false);
  });

  it('jogador: só automações do personagem dele e do NPC que controla', () => {
    expect(canPinToQuickbar(ref('entry', 'golpe'), state(), ana, lore)).toBe(true);
    expect(canPinToQuickbar(ref('entry', 'mordida'), state(), ana, lore)).toBe(true);
    expect(canPinToQuickbar(ref('entry', 'alheia'), state(), ana, lore)).toBe(false);
    expect(canPinToQuickbar(ref('entry', 'geral'), state(), ana, lore)).toBe(false);
  });

  it('jogador: sem sons; Lore só revelada; itens da mesa que existem; efeitos sempre', () => {
    expect(canPinToQuickbar(ref('entry', 'chuva'), state(), ana, lore)).toBe(false);
    expect(canPinToQuickbar(ref('lore', 'revelado'), state(), ana, lore)).toBe(true);
    expect(canPinToQuickbar(ref('lore', 'secreto'), state(), ana, lore)).toBe(false);
    expect(canPinToQuickbar(ref('tableItem', 'mapa'), state(), ana, lore)).toBe(true);
    expect(canPinToQuickbar(ref('tableItem', 'nada'), state(), ana, lore)).toBe(false);
    expect(canPinToQuickbar(fx, state(), ana, lore)).toBe(true);
  });
});

describe('canPinToQuickbar: itens do inventário', () => {
  const withInventory = (): TableState => {
    const s = state();
    s.entries = s.entries.map((e) => (e.id === 'heroi' ? { ...e, sheet: { inventory: [{ id: 'i1', itemId: 'secreto' }] } as never } : e));
    return s;
  };

  it('jogador põe item de inventário que recebe, mesmo fora da Lore; linha inexistente não', () => {
    const lore = () => false;
    expect(canPinToQuickbar({ kind: 'inventory', sheetId: 'heroi', inventoryId: 'i1' }, withInventory(), ana, lore)).toBe(true);
    expect(canPinToQuickbar({ kind: 'inventory', sheetId: 'heroi', inventoryId: 'x' }, withInventory(), ana, lore)).toBe(false);
    expect(canPinToQuickbar({ kind: 'inventory', sheetId: 'sumiu', inventoryId: 'i1' }, withInventory(), ana, lore)).toBe(false);
  });

  it('normaliza e compara referências de inventário', () => {
    const inv: QuickbarRef = { kind: 'inventory', sheetId: 'npc:t1', inventoryId: 'i1' };
    expect(normalizeQuickbars({ ana: [[inv, { kind: 'inventory', sheetId: 'x' }]] })['ana'][0].slice(0, 2)).toEqual([inv, null]);
    expect(sameRef(inv, { ...inv })).toBe(true);
    expect(sameRef(inv, { ...inv, inventoryId: 'i2' })).toBe(false);
  });

  it('na projeção, item de inventário que a conta não recebe vira espaço vazio', () => {
    const inv: QuickbarRef = { kind: 'inventory', sheetId: 'heroi', inventoryId: 'i1' };
    const s = setQuickbar(withInventory(), { userId: 'ana', bar: 0, slots: [inv] });
    expect(ownQuickbars(s, 'ana', withInventory())['ana'][0][0]).toEqual(inv);
    expect(ownQuickbars(s, 'ana', state())['ana'][0][0]).toBeNull();
  });
});

describe('ownQuickbars', () => {
  it('a conta recebe só as barras dela', () => {
    let s = setQuickbar(state(), { userId: 'ana', bar: 0, slots: [fx] });
    s = setQuickbar(s, { userId: 'bia', bar: 0, slots: [fx] });
    expect(Object.keys(ownQuickbars(s, 'ana'))).toEqual(['ana']);
    expect(ownQuickbars(s, 'caio')).toEqual({});
    expect(ownQuickbars(s, undefined)).toEqual({});
  });

  it('na projeção, fichas e itens que a conta não recebe viram espaço vazio', () => {
    const s = setQuickbar(state(), { userId: 'ana', bar: 0, slots: [ref('entry', 'heroi'), ref('entry', 'geral'), ref('tableItem', 'mapa'), ref('lore', 'x'), fx] });
    const visible: TableState = { ...state(), entries: state().entries.filter((e) => e.id !== 'geral'), items: [] };
    expect(ownQuickbars(s, 'ana', visible)['ana'][0].slice(0, 5)).toEqual([ref('entry', 'heroi'), null, null, ref('lore', 'x'), fx]);
  });
});
