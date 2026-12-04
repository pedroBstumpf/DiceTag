import { describe, expect, it } from 'vitest';
import { defaultToken, normalizeGuild, type GuildSheet, type TableEntry, type TableState } from '../src/domain';
import { COMMAND_RULES, type RuleContext } from '../src/realtime/command-rules';
import { COMMAND_SCHEMAS, COMMAND_TYPES } from '../src/realtime/command-schemas';
import { projectState } from '../src/realtime/projection';
import { performRoll } from '../src/realtime/rolls';
import { VisionCache } from '../src/realtime/vision';
import { WorldView } from '../src/realtime/world';

// --- Mesa de exemplo: a guilda da Ana (a Bia não é membro) ----------------------------------

const guild = (): GuildSheet => {
  const g = normalizeGuild(undefined);
  g.themes[0] = { ...g.themes[0], name: 'Mar', tags: [{ id: 'frota', text: 'Frota', level: 3 }], flaw: { id: 'flaw-1', text: 'Dívidas', level: -1 } };
  g.researches[0] = { id: 'study-1', text: 'Estaleiro', sa: 0, sn: 4 };
  g.hierarchy = [{ id: 'rei', title: 'Rei', members: [{ id: 'm1', entryId: 'npc-rei' }] }];
  return g;
};

function table(): TableState {
  const sheet = { race: '', subrace: '', labels: [], relations: [], themes: [], inventory: [{ id: 'i1', itemId: 'espada' }], notes: [], eiros: 0, studies: [] };
  const entries: TableEntry[] = [
    { id: 'pc-ana', kind: 'character', name: 'Ana', createdAt: 1, ownerUserId: 'u-ana', sheet: sheet as never },
    { id: 'pc-bia', kind: 'character', name: 'Bia', createdAt: 1, ownerUserId: 'u-bia', sheet: sheet as never },
    { id: 'npc-rei', kind: 'npc', name: 'Rei Aldren', createdAt: 1, token: { ...defaultToken('npc'), blobId: 'retrato-rei' }, sheet: sheet as never },
    { id: 'npc-segredo', kind: 'npc', name: 'Espião', createdAt: 1, sheet: sheet as never },
    { id: 'guilda', kind: 'guild', name: 'Liga do Mar', createdAt: 1, memberUserIds: ['u-ana'], guild: guild() },
  ];
  return { activeSceneId: 's1', entries, chat: [], scenes: [{ id: 's1', name: 'Porto', gridSize: 70, showGrid: true, tokens: [] }] };
}

const world = new WorldView(() => null);
const gm: RuleContext['viewer'] = { role: 'gm', userId: 'u-gm' };
const ana: RuleContext['viewer'] = { role: 'player', userId: 'u-ana' };
const bia: RuleContext['viewer'] = { role: 'player', userId: 'u-bia' };
const sceneOf = (state: TableState) => new VisionCache((e) => e.token ?? defaultToken(e.kind)).sceneOf(state);

function run(type: (typeof COMMAND_TYPES)[number], payload: unknown, viewer = ana, state = table()) {
  const parsed = COMMAND_SCHEMAS[type].safeParse(payload);
  if (!parsed.success) return { ok: false as const, reason: 'formato' };
  const rule = COMMAND_RULES[type] as (p: unknown, c: RuleContext) => { ok: boolean; reason?: string; payload?: any };
  return rule(parsed.data, { state, viewer, userName: 'Ana', now: 42, full: false, world, playerScene: () => sceneOf(state) });
}

const patch = (p: object, viewer = ana) => run('patchGuild', { entryId: 'guilda', patch: p }, viewer);
const bars = () => guild().bars;

describe('guilda: quem edita', () => {
  it('mestre e membros alteram a guilda; quem não é membro, não', () => {
    expect(patch({ eiros: 10 }, gm).ok).toBe(true);
    expect(patch({ eiros: 10 }, ana).ok).toBe(true);
    expect(patch({ eiros: 10 }, bia).ok).toBe(false);
  });

  it('esquema: nível fora de 1–6, defeito positivo, mais de 7 cards ou campo desconhecido são recusados', () => {
    const themes = guild().themes;
    expect(patch({ themes: [{ ...themes[0], tags: [{ id: 'x', text: 'x', level: 7 }] }] }, gm).ok).toBe(false);
    expect(patch({ themes: [{ ...themes[0], flaw: { id: 'f', text: 'x', level: 2 } }] }, gm).ok).toBe(false);
    const members = Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, blobId: `b${i}` }));
    expect(patch({ hierarchy: [{ id: 'r', title: 'x', members }] }, gm).ok).toBe(false);
    expect(patch({ race: 'Elfo' }, gm).ok).toBe(false);
  });

  it('relações da guilda: de -6 a -1 (negativas) ou de 1 a 6 (positivas); 0 e fora disso, não', () => {
    const rel = (level: number) => patch({ relations: [{ id: 'r', name: 'Coroa', level, description: '' }] });
    expect(rel(-6).ok).toBe(true);
    expect(rel(4).ok).toBe(true);
    expect(rel(0).ok).toBe(false);
    expect(rel(-7).ok).toBe(false);
  });

  it('membro muda o valor das barras, mas não o máximo nem as tira; o SN das pesquisas é do mestre', () => {
    expect(patch({ bars: bars().map((b) => ({ ...b, value: 3 })) }).ok).toBe(true);
    expect(patch({ bars: bars().map((b) => ({ ...b, max: 99 })) }).ok).toBe(false);
    expect(patch({ bars: bars().slice(1) }).ok).toBe(false);
    expect(patch({ bars: bars().map((b) => ({ ...b, max: 99 })) }, gm).ok).toBe(true);
    const researches = guild().researches;
    expect(patch({ researches: researches.map((r) => ({ ...r, sa: 2 })) }).ok).toBe(true);
    expect(patch({ researches: researches.map((r) => ({ ...r, sn: 1 })) }).ok).toBe(false);
  });

  it('hierarquia: o membro põe personagens e NPCs que vê, nunca um NPC escondido', () => {
    const add = (entryId: string) => patch({ hierarchy: [...guild().hierarchy, { id: 'r2', title: 'Soldados', members: [{ id: 'x', entryId }] }] });
    expect(add('pc-bia').ok).toBe(true);
    expect(add('npc-segredo').ok).toBe(false);
    // O NPC que o mestre já pôs continua (não é novo)
    expect(patch({ hierarchy: guild().hierarchy.map((r) => ({ ...r, title: 'Rainha' })) }).ok).toBe(true);
  });

  it('listas por item: juntadas à guilda gravada, com as mesmas regras do membro', () => {
    const lists = (l: object, viewer = ana) => run('patchGuild', { entryId: 'guilda', patch: {}, lists: l }, viewer);
    // Card novo num cargo e título de outro: valores finais, o resto da hierarquia como estava
    const result = lists({ hierarchy: { edit: [{ id: 'rei', lists: { members: { add: [{ id: 'm2', entryId: 'pc-bia' }] } } }] } });
    expect(result.ok).toBe(true);
    expect(result.payload.lists).toBeUndefined();
    expect(result.payload.patch.hierarchy).toEqual([{ id: 'rei', title: 'Rei', members: [{ id: 'm1', entryId: 'npc-rei' }, { id: 'm2', entryId: 'pc-bia' }] }]);
    expect(lists({ hierarchy: { edit: [{ id: 'rei', lists: { members: { add: [{ id: 'm2', entryId: 'npc-segredo' }] } } }] } }).ok).toBe(false);
    expect(lists({ researches: { edit: [{ id: 'study-1', set: { sn: 1 } }] } }).ok).toBe(false);
    expect(lists({ researches: { edit: [{ id: 'study-1', set: { sn: 1 } }] } }, gm).ok).toBe(true);
    // Limite do cargo conferido depois de juntar: 7 cards no máximo
    const many = Array.from({ length: 7 }, (_, i) => ({ id: `x${i}`, blobId: `b${i}` }));
    expect(lists({ hierarchy: { edit: [{ id: 'rei', lists: { members: { add: many } } }] } }, gm).ok).toBe(false);
    expect(lists({ bars: {} }, gm).ok).toBe(false);
  });

  it('membros, a guilda inteira e criar/excluir guilda são do mestre', () => {
    expect(run('setGuildMembers', { entryId: 'guilda', userIds: ['u-ana', 'u-bia'] }, ana).ok).toBe(false);
    expect(run('setGuildMembers', { entryId: 'guilda', userIds: ['u-ana', 'u-bia'] }, gm).ok).toBe(true);
    expect(run('updateEntry', { entryId: 'guilda', patch: { memberUserIds: ['u-bia'] } }, ana).ok).toBe(false);
    expect(run('updateEntry', { entryId: 'guilda', patch: { guild: guild() } }, ana).ok).toBe(false);
    expect(run('updateEntry', { entryId: 'guilda', patch: { name: 'Nova Liga' } }, ana).ok).toBe(true);
    expect(run('addEntry', { entry: { id: 'g2', kind: 'guild', name: 'Outra', createdAt: 1 } }, ana).ok).toBe(false);
    expect(run('removeEntry', { entryId: 'guilda' }, ana).ok).toBe(false);
  });

  it('tesouro: o membro guarda o item do personagem dele na guilda; quem não é membro, não', () => {
    const give = (fromId: string, viewer: RuleContext['viewer']) => run('transferItem', { fromId, inventoryId: 'i1', toId: 'guilda', newEntryId: 'n1' }, viewer);
    expect(give('pc-ana', ana).ok).toBe(true);
    expect(give('pc-bia', bia).ok).toBe(false);
  });
});

describe('guilda: o que cada um recebe', () => {
  it('só membros (e o mestre) recebem a guilda', () => {
    const forAna = projectState(table(), ana, sceneOf(table()));
    const forBia = projectState(table(), bia, sceneOf(table()));
    expect(forAna.entries.some((e) => e.id === 'guilda')).toBe(true);
    expect(forBia.entries.some((e) => e.id === 'guilda')).toBe(false);
  });

  it('NPC da hierarquia vai aos membros com nome e imagem, sem a ficha; o NPC de fora, não', () => {
    const forAna = projectState(table(), ana, sceneOf(table()));
    const rei = forAna.entries.find((e) => e.id === 'npc-rei');
    expect(rei?.name).toBe('Rei Aldren');
    expect(rei?.token?.blobId).toBe('retrato-rei');
    expect(rei?.sheet).toBeUndefined();
    expect(forAna.entries.some((e) => e.id === 'npc-segredo')).toBe(false);
    expect(projectState(table(), bia, sceneOf(table())).entries.some((e) => e.id === 'npc-rei')).toBe(false);
  });
});

describe('guilda: rolagem', () => {
  const roll = (viewer: RuleContext['viewer'], attributes: string[], studies: string[] = [], dice: '2d12' | '4d12' = '4d12', sheetId = 'guilda') =>
    performRoll(table(), { sheetId, roll: { dice, modifier: 0, attributes }, label: 'Rolagem', icon: 'casino', studies }, viewer as never, 'Ana', 1, 'msg', () => 0.99, world);

  it('a guilda rola 4d12 (nunca 2d12); personagens nunca rolam 4d12', () => {
    const result = roll(ana, []);
    expect(result.ok && result.message.roll?.rolls).toHaveLength(4);
    expect(roll(ana, [], [], '2d12').ok).toBe(false);
    expect(roll(ana, [], [], '4d12', 'pc-ana').ok).toBe(false);
    expect(roll(ana, [], [], '2d12', 'pc-ana').ok).toBe(true);
  });

  it('aspectos valem o dobro e o defeito tira o dobro; a rolagem sai no nome da guilda', () => {
    const result = roll(ana, ['frota', 'flaw-1']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.message.roll?.modifier).toBe(6 - 2);
    expect(result.message.author).toBe('Liga do Mar');
  });

  it('pesquisas treinam como os estudos e são gravadas na guilda', () => {
    const result = roll(ana, [], ['study-1']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const save = result.commands.find((c) => c.type === 'patchGuild');
    // Só a pesquisa que mudou (por item): não desfaz o que outro membro edita nas outras
    expect(save?.payload).toEqual({ entryId: 'guilda', patch: {}, lists: { researches: { edit: [{ id: 'study-1', set: { sa: 2 } }] } } });
  });

  it('quem não é membro não rola pela guilda', () => {
    expect(roll(bia, []).ok).toBe(false);
  });
});
