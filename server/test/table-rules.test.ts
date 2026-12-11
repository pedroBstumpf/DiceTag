import { describe, expect, it } from 'vitest';
import { applyCommand, collectBlobIds, defaultToken, normalizeSheet, npcTokenOf, rollDice, type Scene, type TableEntry, type TableState, type WorldItem } from '../src/domain';
import { COMMAND_RULES, type RuleContext } from '../src/realtime/command-rules';
import { COMMAND_SCHEMAS, COMMAND_TYPES } from '../src/realtime/command-schemas';
import { eventVisibleTo, playerVision, projectLore, projectState } from '../src/realtime/projection';
import { controlledNpcChange } from '../src/realtime/sheet-rules';
import { performRoll } from '../src/realtime/rolls';
import { VisionCache } from '../src/realtime/vision';
import { WorldView } from '../src/realtime/world';

// --- Mesa de exemplo ---------------------------------------------------------------

const bars = (spirit = 24) => [
  { id: 'status-body', label: 'Corpo', color: '#ef4444', value: 24, max: 24 },
  { id: 'status-mind', label: 'Mente', color: '#22c55e', value: 24, max: 24 },
  { id: 'status-spirit', label: 'Espírito', color: '#4f86f7', value: spirit, max: 24 },
];
const token = (spirit = 24) => ({ size: 1, vision: { enabled: true, range: 18 }, bars: bars(spirit), tags: [] });
const sheet = (labels: string[]) => ({
  race: '',
  subrace: '',
  labels,
  relations: [],
  inventory: [],
  notes: [{ id: 'background', title: 'Background', content: 'segredo pessoal' }],
  eiros: 0,
  studies: [{ id: 'study-1', text: 'Esgrima', sa: 0, sn: 5 }],
  themes: [
    {
      id: 'theme-1',
      name: 'Guerreira',
      tags: [
        { id: 'forca', text: 'Força', level: 3 },
        { id: 'fogo', text: 'Fogo', level: 4, magic: true },
      ],
      flaws: [{ id: 'medo', text: 'Medo', level: -2 }],
      goal: '',
      goalProgress: 0,
      goalAbandon: 0,
    },
  ],
});

function table(): TableState {
  const entries: TableEntry[] = [
    { id: 'pc-ana', kind: 'character', name: 'Ana', createdAt: 1, ownerUserId: 'u-ana', token: token(), sheet: sheet(['A']) as never },
    { id: 'pc-bia', kind: 'character', name: 'Bia', createdAt: 1, ownerUserId: 'u-bia', token: token(), sheet: sheet(['B']) as never },
    { id: 'npc-orc', kind: 'npc', name: 'Orc', createdAt: 1, token: token(), sheet: sheet(['secreto']) as never },
    { id: 'npc-pet', kind: 'npc', name: 'Lobo', createdAt: 1, token: token(), controllerUserId: 'u-ana', sheet: sheet(['pet']) as never },
    { id: 'act-ana', kind: 'automation', name: 'Golpe', createdAt: 1, ownerEntryId: 'pc-ana' },
    { id: 'act-gm', kind: 'automation', name: 'Emboscada', createdAt: 1 },
    { id: 'act-orc', kind: 'automation', name: 'Machadada', createdAt: 1, ownerEntryId: 'npc-orc' },
  ];
  return {
    activeSceneId: 's1',
    entries,
    sceneFolders: [{ id: 'f1', name: 'Capítulo 2' }],
    chat: [],
    lore: { revealed: ['pasta-publica'] },
    scenes: [
      {
        id: 's1',
        name: 'Ponte',
        gridSize: 70,
        showGrid: true,
        tokens: [
          { id: 't-ana', entryId: 'pc-ana', x: 100, y: 100 },
          { id: 't-orc', entryId: 'npc-orc', x: 500, y: 100, sheet: sheet(['ficha do token']) as never },
          { id: 't-orc2', entryId: 'npc-orc', x: 600, y: 100, inventoryPublic: true, sheet: sheet(['outro token']) as never },
        ],
        walls: [
          { id: 'w1', kind: 'line', points: [{ x: 300, y: 0 }, { x: 300, y: 400 }] },
          { id: 'd1', kind: 'door', points: [{ x: 300, y: 400 }, { x: 300, y: 500 }], open: false },
        ],
        notes: [
          { id: 'n-pub', x: 0, y: 0, title: 'Placa', text: '', color: '#facc15', gmOnly: false },
          { id: 'n-gm', x: 0, y: 0, title: 'Armadilha', text: '', color: '#ef4444', gmOnly: true },
        ],
        effects: [{ id: 'fx-bia', kind: 'explosion', color: '#ef4444', from: { x: 0, y: 0 }, to: { x: 1, y: 1 }, seed: 1, scale: 1, ownerUserId: 'u-bia' }],
      },
      { id: 's2', name: 'Covil (segredo)', gridSize: 70, showGrid: true, folderId: 'f1' },
    ],
  };
}

/** Mundo da mesa: uma Raça, um item numa pasta revelada e um item secreto. */
const worldItems: Record<string, WorldItem> = {
  'pasta-publica': { id: 'pasta-publica', type: 'folder', name: 'Pública', parentId: null, createdAt: 0, updatedAt: 0 },
  espada: { id: 'espada', type: 'item', name: 'Espada', parentId: 'pasta-publica', createdAt: 0, updatedAt: 0 },
  reliquia: { id: 'reliquia', type: 'item', name: 'Relíquia', parentId: null, createdAt: 0, updatedAt: 0 },
  elfo: { id: 'elfo', type: 'race', name: 'Elfo', parentId: null, createdAt: 0, updatedAt: 0, traits: ['Visão no escuro'], statusMods: { 'status-mind': 2 } },
};
const world = new WorldView((id) => worldItems[id] ?? null);

/** A mesa com a cena aberta alterada. */
function withScene(state: TableState, patch: Partial<Scene>): TableState {
  return { ...state, scenes: state.scenes.map((s) => (s.id === state.activeSceneId ? { ...s, ...patch } : s)) };
}

const gm: RuleContext['viewer'] = { role: 'gm', userId: 'u-gm' };
const ana: RuleContext['viewer'] = { role: 'player', userId: 'u-ana' };

/** Cena dos jogadores e estado projetado, como a sala calcula. */
const sceneOf = (state: TableState) => new VisionCache((e) => e.token ?? defaultToken(e.kind)).sceneOf(state);
const viewOf = (state: TableState, viewer: RuleContext['viewer'] = ana) => projectState(state, viewer, sceneOf(state));

/** Valida o formato e aplica a regra, como a sala faz. */
function run(type: (typeof COMMAND_TYPES)[number], payload: unknown, viewer = ana, state = table()) {
  const parsed = COMMAND_SCHEMAS[type].safeParse(payload);
  if (!parsed.success) return { ok: false as const, reason: 'formato' };
  const rule = COMMAND_RULES[type] as (p: unknown, c: RuleContext) => { ok: boolean; reason?: string; payload?: any };
  return rule(parsed.data, { state, viewer, userName: viewer.role === 'gm' ? 'Mestre' : 'Ana', now: 42, full: false, world, playerScene: () => sceneOf(state) });
}

// --- Formato -------------------------------------------------------------------------

describe('formato dos comandos', () => {
  it('há esquema e regra para todo comando do front-end', () => {
    expect(COMMAND_TYPES.length).toBeGreaterThanOrEqual(49);
    for (const type of COMMAND_TYPES) expect(COMMAND_RULES[type]).toBeTypeOf('function');
  });

  it('nomes que alterariam o protótipo não são comandos', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(COMMAND_TYPES).not.toContain(name);
  });

  it('recusa campos desconhecidos, ids inválidos e valores fora do limite', () => {
    expect(run('moveToken', { placementId: 't-ana', x: 1, y: 1, admin: true }, gm).ok).toBe(false);
    expect(run('moveToken', { placementId: '../x', x: 1, y: 1 }, gm).ok).toBe(false);
    expect(run('moveToken', { placementId: 't-ana', x: 1e9, y: 1 }, gm).ok).toBe(false);
    expect(run('addNote', { sceneId: 's1', note: { id: 'n', x: 0, y: 0, title: '', text: '', color: 'red;background:url(x)', gmOnly: false } }, gm).ok).toBe(false);
  });

  it('memória da névoa: no máximo 600 células por lado e dados do tamanho declarado', () => {
    const mask = (cols: number, data: string) => ({ sceneId: 's1', explored: { cell: 10, cols, rows: 10, data } });
    expect(run('setExplored', mask(10, 'AAAAAAAAAAAAAAAAAA=='), gm).ok).toBe(true);
    expect(run('setExplored', mask(601, ''), gm).ok).toBe(false);
    expect(run('setExplored', mask(10, 'A'.repeat(1000)), gm).ok).toBe(false);
  });

  it('o cliente não pode enviar resultado de rolagem pelo chat', () => {
    const message = { id: 'm', at: 0, userId: 'u-ana', author: 'Ana', role: 'player', text: 'oi', roll: { total: 99 } };
    expect(run('addChatMessage', { message }).ok).toBe(false);
  });
});

// --- Permissões --------------------------------------------------------------------

describe('permissões no servidor', () => {
  it('preparação da mesa é só do mestre', () => {
    for (const [type, payload] of [
      ['setActiveScene', { sceneId: 's2' }],
      ['setFog', { sceneId: 's1', enabled: true }],
      ['removeWall', { sceneId: 's1', wallId: 'w1' }],
      ['setLoreReveal', { folderId: 'x', revealed: true }],
      ['clearChat', {}],
      ['setExplored', { sceneId: 's1' }],
      ['setTokenPublic', { placementId: 't-orc', part: 'sheet', value: true }],
    ] as const) {
      expect(run(type, payload).ok, type).toBe(false);
      expect(run(type, payload, gm).ok, type).toBe(true);
    }
  });

  it('jogador move o próprio token, não o dos outros', () => {
    expect(run('moveToken', { placementId: 't-ana', x: 150, y: 100 }).ok).toBe(true);
    expect(run('moveToken', { placementId: 't-orc', x: 150, y: 100 }).ok).toBe(false);
    expect(run('moveTokens', { moves: [{ placementId: 't-ana', x: 1, y: 1 }, { placementId: 't-orc', x: 2, y: 2 }] }).ok).toBe(false);
  });

  it('ordem, trava e giro: quem edita o token; itens no chão, só o mestre', () => {
    const locked = withScene(table(), { tokens: [{ id: 't-ana', entryId: 'pc-ana', x: 100, y: 100, locked: true }] });
    expect(run('setTokenLock', { placementId: 't-ana', locked: true }).ok).toBe(true);
    expect(run('setTokenLock', { placementId: 't-ana', locked: false }, ana, locked).ok).toBe(true);
    expect(run('setTokenLock', { placementId: 't-orc', locked: true }).ok).toBe(false);
    expect(run('setTokenOrder', { placementId: 't-ana', index: 0 }).ok).toBe(true);
    expect(run('setTokenOrder', { placementId: 't-orc', index: 0 }).ok).toBe(false);
    expect(run('setTokenTransform', { placementId: 't-ana', flipX: true, flipY: false, rotation: 90 }).ok).toBe(true);
    expect(run('setTokenTransform', { placementId: 't-orc', flipX: true, flipY: false, rotation: 90 }).ok).toBe(false);
    expect(run('setTokenTransform', { placementId: 't-orc', flipX: true, flipY: false, rotation: 360 }, gm).ok).toBe(false);
    expect(run('setTokenTransform', { placementId: 't-orc', flipX: true, flipY: false, rotation: 359 }, gm).ok).toBe(true);
    expect(run('setDropOrder', { dropId: 'x', index: 0 }).ok).toBe(false);
    expect(run('setDropOrder', { dropId: 'x', index: 0 }, gm).ok).toBe(true);
  });

  it('mover para outra camada (token e item no chão): só o mestre, e só Mapa, Tokens ou Mestre', () => {
    expect(run('setTokenLayer', { placementId: 't-ana', layer: 'map' }).ok).toBe(false);
    expect(run('setTokenLayer', { placementId: 't-ana', layer: 'map' }, gm).ok).toBe(true);
    expect(run('setTokenLayer', { placementId: 't-ana', layer: 'tokens' }, gm).ok).toBe(true);
    expect(run('setTokenLayer', { placementId: 't-ana', layer: 'chao' }, gm).reason).toBe('formato');
    expect(run('setDropLayer', { dropId: 'x', layer: 'gm' }).ok).toBe(false);
    expect(run('setDropLayer', { dropId: 'x', layer: 'gm' }, gm).ok).toBe(true);
    // Campo gravado: só Mapa ou Mestre (Tokens é a ausência do campo)
    expect(run('placeToken', { sceneId: 's1', placement: { id: 'novo', entryId: 'npc-orc', x: 1, y: 1, layer: 'gm' } }, gm).ok).toBe(true);
    expect(run('placeToken', { sceneId: 's1', placement: { id: 'novo', entryId: 'npc-orc', x: 1, y: 1, layer: 'tokens' } }, gm).reason).toBe('formato');
  });

  it('atribuir personagem ou NPC a um jogador: só o mestre; null tira', () => {
    expect(run('assignEntry', { entryId: 'npc-orc', userId: 'u-bia' }).ok).toBe(false);
    expect(run('assignEntry', { entryId: 'npc-orc', userId: 'u-bia' }, gm).ok).toBe(true);
    expect(run('assignEntry', { entryId: 'pc-ana', userId: null }, gm).ok).toBe(true);
    expect(run('assignEntry', { entryId: 'act-gm', userId: 'u-bia' }, gm).ok).toBe(false);
  });

  it('token travado não se move, nem pelo mestre', () => {
    const locked = withScene(table(), { tokens: [{ id: 't-ana', entryId: 'pc-ana', x: 100, y: 100, locked: true }] });
    expect(run('moveToken', { placementId: 't-ana', x: 150, y: 100 }, ana, locked).reason).toMatch(/travado/);
    expect(run('moveToken', { placementId: 't-ana', x: 150, y: 100 }, gm, locked).reason).toMatch(/travado/);
    expect(run('moveTokens', { moves: [{ placementId: 't-ana', x: 150, y: 100 }] }, gm, locked).ok).toBe(false);
    expect(run('updatePlacement', { placementId: 't-ana', patch: { x: 150 } }, gm, locked).ok).toBe(false);
    // Tamanho continua valendo: a trava é só da posição
    expect(run('updatePlacement', { placementId: 't-ana', patch: { size: 2 } }, gm, locked).ok).toBe(true);
  });

  it('paredes e portas fechadas bloqueiam o jogador; o mestre move livre', () => {
    expect(run('moveToken', { placementId: 't-ana', x: 400, y: 100 }).reason).toMatch(/parede/);
    expect(run('moveToken', { placementId: 't-ana', x: 400, y: 450 }).ok).toBe(false);
    expect(run('moveToken', { placementId: 't-ana', x: 400, y: 100 }, gm).ok).toBe(true);
  });

  it('paredes valem em todo movimento do jogador: só x ou só y, camada, segundo token e outra cena', () => {
    // x e y em comandos separados: cada um passa pela parede
    expect(run('updatePlacement', { placementId: 't-ana', patch: { x: 400 } }).reason).toMatch(/parede/);
    expect(run('updatePlacement', { placementId: 't-ana', patch: { x: 200 } }).ok).toBe(true);
    // Trocar de camada é do mestre
    expect(run('updatePlacement', { placementId: 't-ana', patch: { level: 1 } }).ok).toBe(false);
    expect(run('updatePlacement', { placementId: 't-ana', patch: { level: 1 } }, gm).ok).toBe(true);
    // Um token por ficha na cena (um segundo, do outro lado da parede, seria um atalho)
    const copy = { id: 't-ana-2', entryId: 'pc-ana', x: 400, y: 100 };
    expect(run('placeToken', { sceneId: 's1', placement: copy }).reason).toMatch(/já tem um token/);
    expect(run('placeToken', { sceneId: 's1', placement: copy }, gm).ok).toBe(true);
    // Só na camada dos jogadores
    expect(run('placeToken', { sceneId: 's1', placement: { id: 't-pet', entryId: 'npc-pet', x: 1, y: 1, level: 1 } }).ok).toBe(false);
    // Token numa cena que não está aberta: o jogador nem a vê
    const elsewhere = { ...table(), activeSceneId: 's2' };
    expect(run('moveToken', { placementId: 't-ana', x: 150, y: 100 }, ana, elsewhere).ok).toBe(false);
  });

  it('personagem de outro jogador não é editável (diferente do modo local)', () => {
    expect(run('updateEntry', { entryId: 'pc-bia', patch: { name: 'Hackeada' } }).ok).toBe(false);
    expect(run('updateEntry', { entryId: 'pc-ana', patch: { name: 'Ana Clara' } }).ok).toBe(true);
  });

  it('jogador não escolhe controlador, não vincula a outra conta nem altera o SN dos estudos', () => {
    expect(run('updateEntry', { entryId: 'pc-ana', patch: { controllerUserId: 'u-ana' } }).ok).toBe(false);
    expect(run('updateEntry', { entryId: 'pc-ana', patch: { ownerUserId: 'u-bia' } }).ok).toBe(false);
    const studies = [{ id: 'study-1', text: 'Esgrima', sa: 0, sn: 1 }];
    expect(run('updateEntry', { entryId: 'pc-ana', patch: { sheet: { ...sheet(['A']), studies } } }).reason).toMatch(/SN/);
    expect(run('updateEntry', { entryId: 'pc-ana', patch: { sheet: { ...sheet(['A']), studies } } }, gm).ok).toBe(true);
  });

  it('NPC: só quem controla edita; ações do mestre não são do jogador', () => {
    expect(run('updateEntry', { entryId: 'npc-pet', patch: { name: 'Lobo Alfa' } }).ok).toBe(true);
    expect(run('updateEntry', { entryId: 'npc-orc', patch: { name: 'x' } }).ok).toBe(false);
    expect(run('updateEntry', { entryId: 'act-gm', patch: { name: 'x' } }).ok).toBe(false);
    expect(run('removeEntry', { entryId: 'act-ana' }).ok).toBe(true);
  });

  it('personagem criado pelo jogador fica sempre com a conta dele', () => {
    const entry = { id: 'pc-nova', kind: 'character', name: 'Nova', createdAt: 1, ownerUserId: 'u-bia', controllerUserId: 'u-ana' };
    const result = run('addEntry', { entry });
    expect(result.ok).toBe(true);
    expect(result.payload.entry.ownerUserId).toBe('u-ana');
    expect(result.payload.entry.controllerUserId).toBeUndefined();
    expect(run('addEntry', { entry: { id: 'npc-x', kind: 'npc', name: 'x', createdAt: 1 } }).ok).toBe(false);
  });

  it('jogador não cria anotação secreta nem mexe nas do mestre', () => {
    const note = { id: 'n-novo', x: 0, y: 0, title: 'x', text: '', color: '#ffffff', gmOnly: true };
    expect(run('addNote', { sceneId: 's1', note }).payload.note.gmOnly).toBe(false);
    expect(run('removeNote', { sceneId: 's1', noteId: 'n-gm' }).ok).toBe(false);
    expect(run('updateNote', { sceneId: 's1', noteId: 'n-pub', patch: { gmOnly: true } }).ok).toBe(false);
  });

  it('jogador só mexe na cena aberta', () => {
    const stroke = { id: 'st', points: [{ x: 0, y: 0 }], color: '#ffffff', width: 4, opacity: 1 };
    expect(run('addStroke', { sceneId: 's1', stroke }).ok).toBe(true);
    expect(run('addStroke', { sceneId: 's2', stroke }).ok).toBe(false);
  });

  it('efeito fixo: dono carimbado; só o dono e o mestre removem', () => {
    const fx = { id: 'fx-novo', kind: 'heal', color: '#22c55e', from: { x: 0, y: 0 }, to: { x: 1, y: 1 }, seed: 3, scale: 1, ownerUserId: 'u-bia' };
    expect(run('addFixedFx', { sceneId: 's1', fx }).payload.fx.ownerUserId).toBe('u-ana');
    expect(run('removeFixedFx', { sceneId: 's1', fxId: 'fx-bia' }).ok).toBe(false);
    expect(run('removeFixedFx', { sceneId: 's1', fxId: 'fx-bia' }, { role: 'player', userId: 'u-bia' }).ok).toBe(true);
  });

  it('chat: autor, conta, papel e horário vêm do servidor', () => {
    const message = { id: 'm1', at: 0, userId: 'u-gm', author: 'Mestre', role: 'gm', text: 'confia' };
    const result = run('addChatMessage', { message });
    expect(result.payload.message).toMatchObject({ userId: 'u-ana', author: 'Ana', role: 'player', at: 42 });
  });

  it('ids repetidos e mesa cheia são recusados', () => {
    const scene = { id: 's1', name: 'Dup', gridSize: 70, showGrid: true };
    expect(run('addScene', { scene }, gm).ok).toBe(false);
    const parsed = COMMAND_SCHEMAS.addScene.parse({ scene: { ...scene, id: 's9' } });
    expect(COMMAND_RULES.addScene(parsed, { state: table(), viewer: gm, userName: 'Mestre', now: 0, full: true, world, playerScene: () => null }).ok).toBe(false);
  });
});

describe('Barras de Desafio', () => {
  const challenge = { id: 'desafio', title: 'Fuga', level: 8, progress: 0, characterIds: ['pc-ana'], x: 0.3, y: 0.1, width: 0.4 };

  it('só o mestre cria, altera e remove', () => {
    expect(run('addChallenge', { sceneId: 's1', challenge }, ana).ok).toBe(false);
    expect(run('addChallenge', { sceneId: 's1', challenge }, gm).ok).toBe(true);
    const state = { ...table() };
    state.scenes = state.scenes.map((s) => (s.id === 's1' ? { ...s, challenges: [challenge] } : s));
    expect(run('updateChallenge', { sceneId: 's1', challengeId: 'desafio', patch: { progress: 3 } }, ana, state).ok).toBe(false);
    expect(run('updateChallenge', { sceneId: 's1', challengeId: 'desafio', patch: { progress: 3 } }, gm, state).ok).toBe(true);
    expect(run('removeChallenge', { sceneId: 's1', challengeId: 'desafio' }, ana, state).ok).toBe(false);
    expect(run('addChallenge', { sceneId: 's1', challenge }, gm, state).ok).toBe(false); // id repetido
  });

  it('nível de 4 a 24 e barra dentro da tela', () => {
    expect(run('addChallenge', { sceneId: 's1', challenge: { ...challenge, level: 3 } }, gm).ok).toBe(false);
    expect(run('addChallenge', { sceneId: 's1', challenge: { ...challenge, level: 25 } }, gm).ok).toBe(false);
    expect(run('addChallenge', { sceneId: 's1', challenge: { ...challenge, x: 1.5 } }, gm).ok).toBe(false);
  });

  it('NPC atribuído a uma barra da cena do jogador vai com nome e imagem, sem a ficha', () => {
    const chefe: TableEntry = { id: 'npc-chefe', kind: 'npc', name: 'Chefe', createdAt: 1, token: token(), sheet: sheet(['segredo']) as never };
    const base: TableState = { ...table(), entries: [...table().entries, chefe] };
    const bar = { ...challenge, characterIds: ['pc-ana', 'npc-chefe'] };
    expect(viewOf(base).entries.some((e) => e.id === 'npc-chefe')).toBe(false);

    const seen = viewOf(withScene(base, { challenges: [bar] })).entries.find((e) => e.id === 'npc-chefe');
    expect(seen?.name).toBe('Chefe');
    expect(seen?.token).toEqual(chefe.token);
    expect(seen?.sheet).toBeUndefined();

    // Barra de outra cena não revela o NPC
    const elsewhere = { ...base, scenes: base.scenes.map((s) => (s.id === 's2' ? { ...s, challenges: [bar] } : s)) };
    expect(viewOf(elsewhere).entries.some((e) => e.id === 'npc-chefe')).toBe(false);
  });
});

describe('Rótulos de Cena', () => {
  const tag = { id: 'escuro', name: 'Escuridão', level: 3 };

  it('só o mestre cria, altera e remove', () => {
    expect(run('addSceneTag', { sceneId: 's1', tag }, ana).ok).toBe(false);
    expect(run('addSceneTag', { sceneId: 's1', tag }, gm).ok).toBe(true);
    const state = { ...table() };
    state.scenes = state.scenes.map((s) => (s.id === 's1' ? { ...s, sceneTags: [tag] } : s));
    expect(run('updateSceneTag', { sceneId: 's1', tagId: 'escuro', patch: { level: 5 } }, ana, state).ok).toBe(false);
    expect(run('updateSceneTag', { sceneId: 's1', tagId: 'escuro', patch: { level: 5 } }, gm, state).ok).toBe(true);
    expect(run('removeSceneTag', { sceneId: 's1', tagId: 'escuro' }, ana, state).ok).toBe(false);
    expect(run('removeSceneTag', { sceneId: 's1', tagId: 'escuro' }, gm, state).ok).toBe(true);
    expect(run('addSceneTag', { sceneId: 's1', tag }, gm, state).ok).toBe(false); // id repetido
  });

  it('nível de 1 a 12 e nome não vazio', () => {
    expect(run('addSceneTag', { sceneId: 's1', tag: { ...tag, level: 0 } }, gm).ok).toBe(false);
    expect(run('addSceneTag', { sceneId: 's1', tag: { ...tag, level: 13 } }, gm).ok).toBe(false);
    expect(run('addSceneTag', { sceneId: 's1', tag: { ...tag, name: '' } }, gm).ok).toBe(false);
  });
});

describe('Habilidades da mesa', () => {
  const skill = { id: 'golpe', name: 'Golpe', level1: { effect: 'Bate @+2', counter: 'Cai' }, level2: { effect: 'Bate @x2', counter: 'Cai feio' } };
  const withSkills = (): TableState => ({ ...table(), skills: [skill, { ...skill, id: 'fuga', name: 'Fuga' }] });
  /** Temas de Ana com os espaços de Habilidade de "Força" (nível 3) e "Fogo" (nível 4). */
  const themes = (forca: (string | null)[] | undefined, fogo?: (string | null)[]) => [
    {
      id: 'theme-1',
      name: 'Guerreira',
      tags: [
        { id: 'forca', text: 'Força', level: 3, ...(forca && { skills: forca }) },
        { id: 'fogo', text: 'Fogo', level: 4, magic: true, ...(fogo && { skills: fogo }) },
      ],
      flaws: [{ id: 'medo', text: 'Medo', level: -2 }],
      goal: '',
      goalProgress: 0,
      goalAbandon: 0,
    },
  ];
  const withAnaSkills = (forca: (string | null)[]): TableState => {
    const state = withSkills();
    state.entries = state.entries.map((e) => (e.id === 'pc-ana' ? { ...e, sheet: { ...e.sheet!, themes: themes(forca) as never } } : e));
    return state;
  };

  it('só o mestre cria, altera e exclui; o nome é uma palavra só', () => {
    expect(run('addSkill', { skill }, ana).ok).toBe(false);
    expect(run('addSkill', { skill }, gm).ok).toBe(true);
    expect(run('addSkill', { skill: { ...skill, name: 'Golpe Duplo' } }, gm).ok).toBe(false);
    expect(run('addSkill', { skill }, gm, withSkills()).ok).toBe(false); // id repetido
    expect(run('updateSkill', { skillId: 'golpe', patch: { name: 'Pancada' } }, ana, withSkills()).ok).toBe(false);
    expect(run('updateSkill', { skillId: 'golpe', patch: { name: 'Pancada' } }, gm, withSkills()).ok).toBe(true);
    expect(run('removeSkill', { skillId: 'golpe' }, ana, withSkills()).ok).toBe(false);
  });

  it('jogador preenche o espaço liberado pelo nível do Aspecto, com Habilidade da lista', () => {
    const patch = (forca: (string | null)[], fogo?: (string | null)[], state = withSkills()) =>
      run('patchSheet', { sheetId: 'pc-ana', patch: { themes: themes(forca, fogo) } }, ana, state);
    expect(patch(['golpe']).ok).toBe(true); // Força no nível 3: primeiro espaço
    expect(patch(['golpe', 'fuga']).ok).toBe(false); // segundo espaço só no nível 6
    expect(patch(['sumiu']).ok).toBe(false);
    expect(patch(['fuga'], undefined, withAnaSkills(['golpe'])).ok).toBe(false); // trocar é do mestre
    expect(patch([], undefined, withAnaSkills(['golpe'])).ok).toBe(false); // tirar também
    expect(run('patchSheet', { sheetId: 'pc-ana', patch: { themes: themes(['fuga', 'golpe']) } }, gm, withAnaSkills(['golpe'])).ok).toBe(true);
  });
});

describe('Quickbars', () => {
  const pin = (slots: unknown[], viewer = ana, state = table(), bar = 0) => run('setQuickbar', { userId: 'u-bia', bar, slots }, viewer, state);
  const entry = (id: string) => ({ kind: 'entry', id });
  const fx = { kind: 'fx', fx: { kind: 'fireball', color: '#ff0000' } };

  it('a conta é carimbada pelo servidor (ninguém grava nas barras de outro)', () => {
    const result = pin([fx]);
    expect(result.ok).toBe(true);
    expect(result.payload.userId).toBe('u-ana');
  });

  it('jogador põe o que recebe: as próprias ações, fichas, Lore revelada, efeitos', () => {
    expect(pin([entry('act-ana'), entry('pc-bia'), entry('npc-pet'), { kind: 'lore', id: 'espada' }, fx]).ok).toBe(true);
  });

  it('jogador não põe ações dos outros, Lore escondida, pastas, nem formas inválidas', () => {
    expect(pin([entry('act-gm')]).ok).toBe(false);
    expect(pin([entry('act-orc')]).ok).toBe(false);
    expect(pin([{ kind: 'lore', id: 'reliquia' }]).ok).toBe(false);
    expect(pin([{ kind: 'lore', id: 'pasta-publica' }]).ok).toBe(false);
    expect(pin([{ kind: 'fx', fx: { kind: 'nada', color: '#fff' } }]).ok).toBe(false);
    expect(pin([fx], ana, table(), 5).ok).toBe(false);
    expect(pin(Array.from({ length: 11 }, () => fx)).ok).toBe(false);
  });

  it('jogador põe itens dos inventários que recebe, mesmo fora da Lore revelada', () => {
    const withItem = (): TableState => {
      const state = table();
      state.entries = state.entries.map((e) =>
        e.id === 'pc-ana' || e.id === 'npc-orc' ? { ...e, sheet: { ...e.sheet!, inventory: [{ id: 'inv-1', itemId: 'reliquia' }] } } : e,
      );
      return state;
    };
    const inv = (sheetId: string) => ({ kind: 'inventory', sheetId, inventoryId: 'inv-1' });
    expect(pin([inv('pc-ana')], ana, withItem()).ok).toBe(true);
    expect(pin([inv('npc-orc')], ana, withItem()).ok).toBe(false); // a ficha do Orc não chega ao jogador
    expect(pin([{ kind: 'inventory', sheetId: 'pc-ana', inventoryId: 'sumiu' }], ana, withItem()).ok).toBe(false);
    expect(pin([{ kind: 'inventory', sheetId: 'x y', inventoryId: 'inv-1' }], ana, withItem()).ok).toBe(false); // formato
  });

  it('o que já estava na barra pode ser reorganizado mesmo sem acesso', () => {
    const state = { ...table(), quickbars: { 'u-ana': [[entry('act-gm')]] } } as unknown as TableState;
    expect(pin([null, entry('act-gm')], ana, state).ok).toBe(true);
  });

  it('o mestre põe qualquer coisa', () => {
    expect(pin([entry('act-gm'), { kind: 'lore', id: 'reliquia' }], gm).ok).toBe(true);
  });

  it('cada jogador recebe só as próprias barras, sem as fichas que não vê', () => {
    const state = { ...table(), quickbars: { 'u-ana': [[entry('act-ana'), entry('act-gm')]], 'u-bia': [[fx]] } } as unknown as TableState;
    const view = viewOf(state);
    expect(Object.keys(view.quickbars ?? {})).toEqual(['u-ana']);
    expect(view.quickbars?.['u-ana'][0]).toEqual([entry('act-ana'), null]);
    expect(Object.keys(viewOf(state, gm).quickbars ?? {})).toEqual(['u-ana', 'u-bia']);
  });
});

// --- Camadas -------------------------------------------------------------------------------

describe('camada do Mestre', () => {
  const stroke = (id: string, extra: object = {}) => ({ id, points: [{ x: 0, y: 0 }], color: '#fff', width: 4, opacity: 1, ...extra });
  const secret = (): TableState =>
    withScene(table(), {
      tokens: [
        { id: 't-ana', entryId: 'pc-ana', x: 100, y: 100 },
        { id: 't-orc', entryId: 'npc-orc', x: 500, y: 100, layer: 'gm' },
        { id: 't-orc2', entryId: 'npc-orc', x: 600, y: 100, layer: 'gm' },
        { id: 't-arvore', entryId: 'npc-pet', x: 700, y: 100, layer: 'map' },
      ],
      drops: [
        { id: 'bau', x: 0, y: 0, layer: 'gm', item: { id: 'i1', itemId: 'espada' } },
        { id: 'moeda', x: 0, y: 0, item: { id: 'i2', itemId: 'espada' } },
      ],
      drawings: [stroke('rota-secreta', { layer: 'gm' }), stroke('placa'), stroke('telhado', { level: 1 })],
    });

  it('não chega ao jogador: tokens, itens, desenhos e a ficha do NPC que só está nela', () => {
    const scene = viewOf(secret()).scenes[0];
    expect(scene.tokens?.map((t) => t.id)).toEqual(['t-ana', 't-arvore']);
    expect(scene.drops?.map((d) => d.id)).toEqual(['moeda']);
    // Desenhos: só os do andar dele (o do andar 1 também fica de fora)
    expect(scene.drawings?.map((s) => s.id)).toEqual(['placa']);
    expect(viewOf(secret()).entries.some((e) => e.id === 'npc-orc')).toBe(false);
    expect(JSON.stringify(viewOf(secret()))).not.toContain('rota-secreta');
  });

  it('jogador só mexe na camada Tokens (o próprio personagem na camada Mapa fica fixo)', () => {
    const fixed = withScene(table(), {
      tokens: [{ id: 't-ana', entryId: 'pc-ana', x: 100, y: 100, layer: 'map' }],
      drops: [{ id: 'cenario', x: 0, y: 0, layer: 'map', item: { id: 'i1', itemId: 'espada' } }],
      drawings: [stroke('mapa', { layer: 'map' }), stroke('livre')],
    });
    expect(run('moveToken', { placementId: 't-ana', x: 150, y: 100 }, ana, fixed).ok).toBe(false);
    expect(run('moveTokens', { moves: [{ placementId: 't-ana', x: 150, y: 100 }] }, ana, fixed).ok).toBe(false);
    expect(run('updatePlacement', { placementId: 't-ana', patch: { x: 150 } }, ana, fixed).ok).toBe(false);
    expect(run('removeToken', { placementId: 't-ana' }, ana, fixed).ok).toBe(false);
    expect(run('setTokenLock', { placementId: 't-ana', locked: true }, ana, fixed).ok).toBe(false);
    expect(run('moveToken', { placementId: 't-ana', x: 150, y: 100 }, gm, fixed).ok).toBe(true);
    // Trocar de camada é do mestre, também por updatePlacement
    expect(run('updatePlacement', { placementId: 't-ana', patch: { layer: 'map' } }).ok).toBe(false);
    expect(run('updatePlacement', { placementId: 't-ana', patch: { layer: 'map' } }, gm).ok).toBe(true);
    // Desenhos: o jogador cria e apaga só na camada Tokens
    expect(run('addStroke', { sceneId: 's1', stroke: stroke('novo', { layer: 'gm' }) }).ok).toBe(false);
    expect(run('addStroke', { sceneId: 's1', stroke: stroke('novo') }).ok).toBe(true);
    expect(run('eraseStrokes', { sceneId: 's1', strokeIds: ['mapa'] }, ana, fixed).ok).toBe(false);
    expect(run('eraseStrokes', { sceneId: 's1', strokeIds: ['livre'] }, ana, fixed).ok).toBe(true);
    expect(run('restoreStrokes', { sceneId: 's1', removed: [{ stroke: stroke('mapa', { layer: 'map' }), index: 0 }] }, ana, fixed).ok).toBe(false);
    expect(run('restoreStrokes', { sceneId: 's1', removed: [{ stroke: stroke('livre'), index: 0 }] }, ana, fixed).ok).toBe(true);
    // Item da camada Mapa é cenário: o jogador não pega
    expect(run('pickUpDrop', { dropId: 'cenario', sheetId: 'pc-ana', newEntryId: 'n1' }, ana, fixed).ok).toBe(false);
    expect(run('pickUpDrop', { dropId: 'cenario', sheetId: 'pc-ana', newEntryId: 'n1' }, gm, fixed).ok).toBe(true);
  });

  it('jogador larga do inventário sempre na camada Tokens', () => {
    const state = table();
    const sheet = state.entries.find((e) => e.id === 'pc-ana')!.sheet!;
    sheet.inventory = [{ id: 'inv-1', itemId: 'espada' }];
    const drop = { sceneId: 's1', sheetId: 'pc-ana', inventoryId: 'inv-1', dropId: 'd1', itemEntryId: 'u1', x: 1, y: 1, layer: 'gm' };
    const result = run('dropFromInventory', drop, ana, state);
    expect(result.ok).toBe(true);
    expect('layer' in result.payload).toBe(false);
    expect(run('dropFromInventory', drop, gm, state).payload.layer).toBe('gm');
  });

  it('o mestre recebe tudo', () => {
    const scene = viewOf(secret(), gm).scenes[0];
    expect(scene.tokens).toHaveLength(4);
    expect(scene.drops).toHaveLength(2);
    expect(scene.drawings).toHaveLength(3);
  });
});

// --- Ficha ---------------------------------------------------------------------------------

describe('sons em tempo real', () => {
  const withSound = (playing: boolean): TableState => {
    const state = table();
    state.entries = [...state.entries, { id: 'trilha', kind: 'sound', name: 'Emboscada no fim da ponte', createdAt: 1, blobId: 'arquivo', volume: 0.5, loop: true }];
    state.playing = playing ? [{ entryId: 'trilha', startedAt: 1 }] : [];
    return state;
  };

  it('só o mestre toca e para; o horário é o do servidor', () => {
    const start = { entryId: 'trilha', playing: true, startedAt: 999 };
    expect(run('setSoundPlaying', start, ana, withSound(false)).ok).toBe(false);
    expect(run('stopAllSounds', {}, ana, withSound(true)).ok).toBe(false);
    const verdict = run('setSoundPlaying', start, gm, withSound(false));
    expect(verdict.ok).toBe(true);
    expect(verdict.payload.startedAt).toBe(42);
    expect(run('setSoundPlaying', { ...start, entryId: 'pc-ana' }, gm, withSound(false)).ok).toBe(false);
  });

  it('avançar ou voltar a faixa: o início fica offset ms antes do horário do servidor', () => {
    const seek = { entryId: 'trilha', playing: true, startedAt: 999, offset: 30 };
    expect(run('setSoundPlaying', seek, ana, withSound(true)).ok).toBe(false);
    expect(run('setSoundPlaying', seek, gm, withSound(true)).payload.startedAt).toBe(12);
    // Nunca antes do horário 0
    expect(run('setSoundPlaying', { ...seek, offset: 1000 }, gm, withSound(true)).payload.startedAt).toBe(0);
  });

  it('o jogador recebe só o som que está tocando, sem o nome da faixa', () => {
    expect(viewOf(withSound(false)).entries.some((e) => e.kind === 'sound')).toBe(false);
    const sound = viewOf(withSound(true)).entries.find((e) => e.kind === 'sound');
    expect(sound).toMatchObject({ id: 'trilha', name: '', blobId: 'arquivo', volume: 0.5, loop: true });
    expect(JSON.stringify(viewOf(withSound(true)))).not.toContain('Emboscada');
  });

  it('pastas da aba Sons: só o mestre organiza; o jogador não recebe pastas nem a pasta do som', () => {
    const state = { ...withSound(true), soundFolders: [{ id: 'pasta-combate', name: 'Combate' }] };
    state.entries = state.entries.map((e) => (e.id === 'trilha' ? { ...e, folderId: 'pasta-combate' } : e));
    const folder = { folder: { id: 'pasta-nova', name: 'Ambiente', parentId: 'pasta-combate' } };
    expect(run('addSoundFolder', folder, ana, state).ok).toBe(false);
    expect(run('addSoundFolder', folder, gm, state).ok).toBe(true);
    expect(run('addSoundFolder', { folder: { id: 'pasta-combate', name: 'De novo' } }, gm, state).ok).toBe(false);
    expect(run('moveSoundToFolder', { entryId: 'trilha', folderId: null }, ana, state).ok).toBe(false);
    expect(run('moveSoundToFolder', { entryId: 'trilha', folderId: null }, gm, state).ok).toBe(true);
    expect(run('removeSoundFolder', { folderId: 'pasta-combate' }, ana, state).ok).toBe(false);
    expect(run('updateEntry', { entryId: 'trilha', patch: { folderId: 'pasta-combate' } }, ana, state).ok).toBe(false);
    const view = viewOf(state);
    expect(view.soundFolders).toEqual([]);
    expect(view.entries.find((e) => e.id === 'trilha')?.folderId).toBeUndefined();
  });

  it('som ambiente: só o mestre desenha, e a área aponta para um som que existe', () => {
    const state = withSound(false);
    const zone = { id: 'z1', cx: 100, cy: 100, r: 70, entryId: 'trilha' };
    expect(run('addSoundZone', { sceneId: 's1', zone }, ana, state).ok).toBe(false);
    expect(run('addSoundZone', { sceneId: 's1', zone }, gm, state).ok).toBe(true);
    expect(run('addSoundZone', { sceneId: 's1', zone: { ...zone, entryId: 'pc-ana' } }, gm, state).ok).toBe(false);
    expect(run('addSoundZone', { sceneId: 's1', zone: { ...zone, r: 0 } }, gm, state).ok).toBe(false);
    const withZone = withScene(state, { soundZones: [zone] });
    expect(run('addSoundZone', { sceneId: 's1', zone }, gm, withZone).ok).toBe(false);
    expect(run('updateSoundZone', { sceneId: 's1', zone: { ...zone, r: 140 } }, ana, withZone).ok).toBe(false);
    expect(run('updateSoundZone', { sceneId: 's1', zone: { ...zone, r: 140 } }, gm, withZone).ok).toBe(true);
    expect(run('removeSoundZone', { sceneId: 's1', zoneId: 'z1' }, ana, withZone).ok).toBe(false);
  });

  it('som ambiente: o jogador recebe as áreas da camada dele e o som delas, sem o nome', () => {
    const zones = [
      { id: 'z-terreo', cx: 100, cy: 100, r: 70, entryId: 'trilha' },
      { id: 'z-torre', cx: 100, cy: 100, r: 70, entryId: 'trilha', level: 1 },
    ];
    const view = viewOf(withScene(withSound(false), { soundZones: zones }));
    expect(view.scenes[0].soundZones?.map((z) => z.id)).toEqual(['z-terreo']);
    expect(view.entries.find((e) => e.kind === 'sound')).toMatchObject({ id: 'trilha', name: '', blobId: 'arquivo' });
    expect(JSON.stringify(view)).not.toContain('Emboscada');
  });
});

describe('itens que mudam de lugar (um comando só)', () => {
  const adaga = { id: 'linha', itemId: 'espada', price: 4, quantity: 2 };
  /** Mesa com o item na ficha da Ana e na cópia do token `t-orc2` (inventário liberado). */
  function shop(mut: { public?: boolean; eiros?: number; drop?: boolean } = {}): TableState {
    const state = table();
    return {
      ...state,
      entries: state.entries.map((e) => (e.id === 'pc-ana' ? { ...e, sheet: { ...(e.sheet as object), inventory: [{ id: 'minha', itemId: 'espada' }], eiros: mut.eiros ?? 10 } as never } : e)),
      scenes: state.scenes.map((s) =>
        s.id !== 's1'
          ? s
          : {
              ...s,
              drops: mut.drop ? [{ id: 'chao', x: 100, y: 100, item: { id: 'x', itemId: 'espada' } }] : [],
              tokens: s.tokens!.map((tk) =>
                tk.id === 't-orc2' ? { ...tk, inventoryPublic: mut.public ?? true, sheet: { ...(tk.sheet as object), inventory: [adaga] } as never } : tk,
              ),
            },
      ),
    };
  }
  const buy = { fromId: 'npc:t-orc2', inventoryId: 'linha', toId: 'pc-ana', newEntryId: 'nova' };

  it('comprar: o preço vem da loja, nunca do cliente', () => {
    const verdict = run('transferItem', { ...buy, cost: 0 }, ana, shop());
    expect(verdict.ok).toBe(true);
    expect(verdict.payload.cost).toBe(4);
  });

  it('comprar: recusa sem Eiros, item fora de venda e loja que o mestre não liberou', () => {
    expect(run('transferItem', buy, ana, shop({ eiros: 3 })).reason).toBe('Eiros insuficientes.');
    expect(run('transferItem', buy, ana, shop({ public: false })).ok).toBe(false);
    const notForSale = shop();
    notForSale.scenes[0].tokens![2].sheet!.inventory = [{ id: 'linha', itemId: 'espada' }];
    expect(run('transferItem', buy, ana, notForSale).reason).toBe('Este item não está à venda.');
  });

  it('comprar: só para ficha da própria conta', () => {
    expect(run('transferItem', { ...buy, toId: 'pc-bia' }, ana, shop()).ok).toBe(false);
  });

  it('lootear: token derrotado sai de graça, mesmo com o inventário não liberado', () => {
    const state = shop({ public: false });
    state.scenes[0].tokens![2].bars = [{ id: 'status-body', label: 'Corpo', value: 0, max: 10, color: '#ff0000' }];
    const verdict = run('transferItem', { ...buy, cost: 7 }, ana, state);
    expect(verdict.ok).toBe(true);
    expect(verdict.payload.cost).toBeUndefined();
  });

  it('"Dar para": da própria ficha para o personagem de outro, sem cobrar nada', () => {
    const give = { fromId: 'pc-ana', inventoryId: 'minha', toId: 'pc-bia', newEntryId: 'nova', cost: 5 };
    const verdict = run('transferItem', give, ana, shop());
    expect(verdict.ok).toBe(true);
    expect(verdict.payload.cost).toBeUndefined();
  });

  it('não dá para tirar item da ficha de outro jogador', () => {
    const state = shop();
    state.entries = state.entries.map((e) => (e.id === 'pc-bia' ? { ...e, sheet: { ...(e.sheet as object), inventory: [{ id: 'dela', itemId: 'espada' }] } as never } : e));
    expect(run('transferItem', { fromId: 'pc-bia', inventoryId: 'dela', toId: 'pc-ana', newEntryId: 'nova' }, ana, state).ok).toBe(false);
  });

  it('largar: o jogador larga da própria ficha, na cena aberta e na camada dele', () => {
    const drop = { sceneId: 's1', sheetId: 'pc-ana', inventoryId: 'minha', dropId: 'novo', itemEntryId: 'u', x: 1, y: 1, level: 3 };
    const verdict = run('dropFromInventory', drop, ana, shop());
    expect(verdict.ok).toBe(true);
    expect(verdict.payload.level).toBe(0);
    expect(run('dropFromInventory', { ...drop, sceneId: 's2' }, ana, shop()).ok).toBe(false);
    expect(run('dropFromInventory', { ...drop, sheetId: 'pc-bia' }, ana, shop()).ok).toBe(false);
    expect(run('dropFromInventory', { ...drop, inventoryId: 'nada' }, ana, shop()).reason).toBe('Este item acabou.');
  });

  it('pegar: precisa editar a ficha e enxergar o item; com névoa, o que está fora da visão não vale', () => {
    const pick = { dropId: 'chao', sheetId: 'pc-ana', newEntryId: 'nova' };
    expect(run('pickUpDrop', pick, ana, shop({ drop: true })).ok).toBe(true);
    expect(run('pickUpDrop', { ...pick, sheetId: 'pc-bia' }, ana, shop({ drop: true })).ok).toBe(false);
    const fogged = withScene(shop({ drop: true }), { fog: { enabled: true }, drops: [{ id: 'chao', x: 99_000, y: 99_000, item: { id: 'x', itemId: 'espada' } }] });
    expect(run('pickUpDrop', pick, ana, fogged).ok).toBe(false);
    expect(run('pickUpDrop', pick, gm, fogged).ok).toBe(true);
  });

  it('documento no chão: só personagem que a conta edita pega, se o vê; nunca vira item de inventário', () => {
    const doc = { id: 'carta', kind: 'document' as const, x: 1, y: 1, item: { id: 'x', itemId: 'doc-1' } };
    const state = withScene(shop(), { drops: [doc] });
    const page = { id: 'pg', title: 'Carta', content: '<p onclick="x()">oi</p>' };
    const pick = { dropId: 'carta', sheetId: 'pc-ana', page };
    const verdict = run('pickUpDocument', pick, ana, state);
    expect(verdict.ok).toBe(true);
    // O texto chega limpo
    expect(verdict.payload.page.content).toBe('<p>oi</p>');
    expect(run('pickUpDocument', { ...pick, sheetId: 'pc-bia' }, ana, state).ok).toBe(false);
    expect(run('pickUpDocument', { ...pick, sheetId: 'npc-orc' }, gm, state).reason).toBe('Só personagens guardam documentos.');
    expect(run('pickUpDrop', { dropId: 'carta', sheetId: 'pc-ana', newEntryId: 'n' }, gm, state).ok).toBe(false);
    const fogged = withScene(shop(), { fog: { enabled: true }, drops: [{ ...doc, x: 99_000, y: 99_000 }] });
    expect(run('pickUpDocument', pick, ana, fogged).ok).toBe(false);
    expect(run('pickUpDocument', pick, gm, fogged).ok).toBe(true);
    expect(run('pickUpDocument', { ...pick, dropId: 'chao' }, ana, shop({ drop: true })).reason).toBe('Este documento não está mais aqui.');
  });

  it('recusa ficha com id malformado e linha repetida', () => {
    expect(run('transferItem', { ...buy, fromId: '../x' }, ana, shop()).ok).toBe(false);
    expect(run('transferItem', { fromId: 'pc-ana', inventoryId: 'minha', toId: 'pc-ana', newEntryId: 'n' }, ana, shop()).ok).toBe(false);
    expect(run('transferItem', { ...buy, newEntryId: 'minha' }, ana, shop()).reason).toBe('Item já existe.');
  });
});

describe('ficha: regras do servidor para o jogador', () => {
  const updateSheet = (s: unknown, viewer = ana) => run('updateEntry', { entryId: 'pc-ana', patch: { sheet: s } }, viewer);
  const updateBars = (b: unknown, viewer = ana) => run('updateEntry', { entryId: 'pc-ana', patch: { token: { ...token(), bars: b } } }, viewer);

  it('esquema: níveis fora das regras e campos desconhecidos são recusados (até para o mestre)', () => {
    const [first] = sheet(['A']).themes;
    const withTag = (level: number) => ({ ...sheet(['A']), themes: [{ ...first, tags: [{ id: 'x', text: 'X', level }] }] });
    expect(updateSheet(withTag(6), gm).ok).toBe(true);
    expect(updateSheet(withTag(99), gm).ok).toBe(false);
    expect(updateSheet({ ...sheet(['A']), themes: [{ ...first, flaws: [{ id: 'f', text: 'F', level: 2 }] }] }, gm).ok).toBe(false);
    expect(updateSheet({ ...sheet(['A']), eiros: -1 }, gm).ok).toBe(false);
    expect(updateSheet({ ...sheet(['A']), admin: true }, gm).ok).toBe(false);
  });

  it('relações: positivas (1 a 6) ou negativas (-1 a -6), no personagem e no NPC; 0 e fora disso, não', () => {
    const rel = (level: number, sheetId = 'pc-ana', viewer = ana) =>
      run('patchSheet', { sheetId, patch: { relations: [{ id: 'r', name: 'Rival', level, description: '' }] } }, viewer);
    expect(rel(-6).ok).toBe(true);
    expect(rel(3).ok).toBe(true);
    expect(rel(0).ok).toBe(false);
    expect(rel(-7).ok).toBe(false);
    expect(rel(-2, 'npc-pet').ok).toBe(true);
  });

  it('jogador muda o valor das barras de status, mas não o máximo nem as remove; o mestre muda', () => {
    const hurt = bars().map((b) => (b.id === 'status-body' ? { ...b, value: 10 } : b));
    const stronger = bars().map((b) => (b.id === 'status-body' ? { ...b, max: 99 } : b));
    expect(updateBars(hurt).ok).toBe(true);
    expect(updateBars(stronger).reason).toMatch(/máximo/);
    expect(updateBars(bars().slice(1)).reason).toMatch(/removidas/);
    expect(updateBars(stronger, gm).ok).toBe(true);
  });

  it('raça: o servidor aplica a do mundo (rótulos e máximo); o que o cliente diz ter aplicado é ignorado', () => {
    const forged = { ...sheet(['A']), raceRef: { id: 'elfo' }, race: 'Elfo', appliedRaces: { race: { labels: [], mods: { 'status-mind': 50 } } } };
    const result = updateSheet(forged);
    expect(result.ok).toBe(true);
    expect(result.payload.patch.sheet.appliedRaces.race.mods).toEqual({ 'status-mind': 2 });
    expect(result.payload.patch.sheet.labels).toEqual(['A', 'Visão no escuro']);
    expect(result.payload.patch.token.bars.find((b: { id: string }) => b.id === 'status-mind').max).toBe(26);

    expect(updateSheet({ ...sheet(['A']), raceRef: { id: 'reliquia' } }).reason).toMatch(/Raça/);
    // Sem trocar a raça, o "aplicado" forjado some (vale o gravado)
    const sneaky = { ...sheet(['A']), appliedRaces: { race: { labels: [], mods: { 'status-mind': 50 } } } };
    expect(updateSheet(sneaky).payload.patch.sheet.appliedRaces).toBeUndefined();
  });

  it('inventário: item do mundo só se revelado; item da mesa só se existe', () => {
    const withItem = (item: object) => ({ ...sheet(['A']), inventory: [{ id: 'linha', ...item }] });
    expect(updateSheet(withItem({ itemId: 'espada' })).ok).toBe(true);
    expect(updateSheet(withItem({ itemId: 'reliquia' })).ok).toBe(false);
    expect(updateSheet(withItem({ itemId: 'nao-existe', table: true })).ok).toBe(false);
    expect(updateSheet(withItem({ itemId: 'reliquia' }), gm).ok).toBe(true);
  });

  describe('por campo (patchSheet)', () => {
    const patch = (p: object, sheetId = 'pc-ana', viewer = ana) => run('patchSheet', { sheetId, patch: p }, viewer);

    it('leva só os campos alterados; ficha de outra conta ou de NPC alheio é recusada', () => {
      const result = patch({ eiros: 12 });
      expect(result.ok).toBe(true);
      expect(result.payload.patch).toEqual({ eiros: 12 });
      expect(patch({ eiros: 12 }, 'pc-bia').ok).toBe(false);
      expect(patch({ eiros: 12 }, 'npc-orc').ok).toBe(false);
      expect(patch({ eiros: 12 }, 'npc:t-orc').ok).toBe(false);
      expect(patch({ eiros: 12 }, 'npc:t-orc', gm).ok).toBe(true);
      expect(patch({ eiros: 12 }, 'nao-existe', gm).reason).toMatch(/Ficha/);
    });

    it('mesmas regras da ficha inteira: SN, itens e campos desconhecidos', () => {
      expect(patch({ studies: [{ id: 'study-1', text: 'Esgrima', sa: 1, sn: 9 }] }).reason).toMatch(/SN/);
      expect(patch({ studies: [{ id: 'study-1', text: 'Esgrima', sa: 1, sn: 5 }] }).ok).toBe(true);
      // Ligar o estudo a um Aspecto (mesmo SN gravado) é do jogador
      expect(patch({ studies: [{ id: 'study-1', text: 'Força', sa: 1, sn: 5, tagId: 'forca' }] }).ok).toBe(true);
      expect(patch({ inventory: [{ id: 'linha', itemId: 'reliquia' }] }).ok).toBe(false);
      expect(patch({ inventory: [{ id: 'linha', itemId: 'espada' }] }).ok).toBe(true);
      expect(patch({ admin: true }, 'pc-ana', gm).ok).toBe(false);
    });

    it('raça: o servidor aplica e manda junto tudo o que ela reescreve, com as barras', () => {
      const result = patch({ raceRef: { id: 'elfo' } });
      expect(result.ok).toBe(true);
      expect(result.payload.patch).toMatchObject({ race: 'Elfo', raceRef: { id: 'elfo' }, labels: ['A', 'Visão no escuro'] });
      expect(result.payload.bars.find((b: { id: string }) => b.id === 'status-mind').max).toBe(26);
      // Barras mandadas pelo jogador são ignoradas
      expect(run('patchSheet', { sheetId: 'pc-ana', patch: { eiros: 1 }, bars: bars().map((b) => ({ ...b, max: 99 })) }).payload.bars).toBeUndefined();
    });

    it('tamanho e idade: número de 1 a 6, null apaga', () => {
      expect(patch({ size: 3, age: 6 }).payload.patch).toEqual({ size: 3, age: 6 });
      expect(patch({ size: null }).payload.patch).toEqual({ size: null });
      expect(patch({ size: 0 }).ok).toBe(false);
      expect(patch({ age: 7 }).ok).toBe(false);
      expect(patch({ age: 2.5 }).ok).toBe(false);
    });

    it('pontos de estória: inteiro de 0 a 2', () => {
      expect(patch({ storyPoints: 2 }).payload.patch).toEqual({ storyPoints: 2 });
      expect(patch({ storyPoints: 0 }).payload.patch).toEqual({ storyPoints: 0 });
      expect(patch({ storyPoints: 3 }).ok).toBe(false);
      expect(patch({ storyPoints: -1 }).ok).toBe(false);
      expect(patch({ storyPoints: 1.5 }).ok).toBe(false);
    });

    it('tirar a raça escolhida chega como null (apagar o campo)', () => {
      const elf = { ...table(), entries: table().entries.map((e) => (e.id === 'pc-ana' ? { ...e, sheet: { ...e.sheet!, raceRef: { id: 'elfo' }, race: 'Elfo' } } : e)) };
      const result = run('patchSheet', { sheetId: 'pc-ana', patch: { raceRef: null } }, ana, elf);
      expect(result.ok).toBe(true);
      expect(result.payload.patch.raceRef).toBeNull();
      expect(result.payload.patch.race).toBe('');
    });
  });

  describe('listas por item (patchSheet.lists)', () => {
    const lists = (l: object, viewer = ana, sheetId = 'pc-ana', state = table()) => run('patchSheet', { sheetId, patch: {}, lists: l }, viewer, state);
    /** A ficha da Ana depois de o mestre já ter criado uma página nova (a tela da Ana ainda não a tem). */
    const withGmPage = () => {
      const state = table();
      const ana0 = state.entries[0];
      state.entries[0] = { ...ana0, sheet: { ...ana0.sheet!, notes: [...ana0.sheet!.notes, { id: 'mapa', title: 'Mapa', content: 'rotas' }] } };
      return state;
    };

    it('junta à ficha gravada e repassa a lista final: a página do mestre não some', () => {
      const result = lists({ notes: { edit: [{ id: 'background', set: { content: '<p>diário</p>' } }] } }, ana, 'pc-ana', withGmPage());
      expect(result.ok).toBe(true);
      expect(result.payload.lists).toBeUndefined();
      expect(result.payload.patch.notes.map((n: { id: string }) => n.id)).toEqual(['background', 'journal', 'mapa']);
      expect(result.payload.patch.notes[0].content).toBe('<p>diário</p>');
    });

    it('o mestre também: Aspecto do tema por item, o resto do tema como estava', () => {
      const result = lists({ themes: { edit: [{ id: 'theme-1', lists: { tags: { edit: [{ id: 'forca', set: { level: 5 } }] } } }] } }, gm);
      expect(result.ok).toBe(true);
      const [theme] = result.payload.patch.themes;
      expect(theme.name).toBe('Guerreira');
      expect(theme.tags.map((t: { level: number }) => t.level)).toEqual([5, 4]);
    });

    it('confere o resultado com o esquema da ficha inteira (limites e texto rico limpo)', () => {
      expect(lists({ themes: { edit: [{ id: 'theme-1', set: { name: null } }] } }, gm).ok).toBe(false);
      expect(lists({ themes: { edit: [{ id: 'theme-1', lists: { tags: { edit: [{ id: 'forca', set: { level: 9 } }] } } }] } }, gm).ok).toBe(false);
      const many = Array.from({ length: 101 }, (_, i) => ({ id: `r${i}`, name: 'R', level: 1, description: '' }));
      expect(lists({ relations: { add: many } }, gm).ok).toBe(false);
      const dirty = lists({ notes: { add: [{ id: 'p', title: 'P', content: '<p onclick="x()">oi</p><script>x()</script>' }] } });
      expect(dirty.payload.patch.notes.at(-1).content).toBe('<p>oi</p>');
    });

    it('formato estrito: campo desconhecido no item, sublista que não existe ou lista que não vai por item', () => {
      expect(lists({ notes: { edit: [{ id: 'background', set: { admin: true } }] } }).ok).toBe(false);
      expect(lists({ notes: { edit: [{ id: 'background', lists: { tags: {} } }] } }).ok).toBe(false);
      expect(lists({ labels: { add: [] } }).ok).toBe(false);
    });

    it('as regras do jogador valem para o resultado: SN e item novo no inventário', () => {
      expect(lists({ studies: { edit: [{ id: 'study-1', set: { sn: 9 } }] } }).reason).toMatch(/SN/);
      expect(lists({ studies: { edit: [{ id: 'study-1', set: { sa: 2 } }] } }).ok).toBe(true);
      expect(lists({ inventory: { add: [{ id: 'linha', itemId: 'reliquia' }] } }).ok).toBe(false);
      expect(lists({ inventory: { add: [{ id: 'linha', itemId: 'espada' }] } }).payload.patch.inventory).toEqual([{ id: 'linha', itemId: 'espada' }]);
      expect(lists({ notes: {} }, ana, 'pc-bia').ok).toBe(false);
    });

    it('cópia da ficha no token de NPC', () => {
      const result = lists({ relations: { add: [{ id: 'r', name: 'Rei', level: 2, description: '' }] } }, gm, 'npc:t-orc');
      expect(result.ok).toBe(true);
      expect(result.payload.patch.relations).toEqual([{ id: 'r', name: 'Rei', level: 2, description: '' }]);
    });
  });

  it('token novo do jogador leva só a posição (ficha, barras e liberações vêm da ficha de origem)', () => {
    const placement = { id: 't-pet', entryId: 'npc-pet', x: 1, y: 1, bars: bars(), sheet: sheet(['forjada']), size: 6, sheetPublic: true };
    expect(run('placeToken', { sceneId: 's1', placement }).payload.placement).toEqual({ id: 't-pet', entryId: 'npc-pet', x: 1, y: 1 });
  });

  it('personagem novo do jogador começa com o máximo padrão das barras', () => {
    const entry = { id: 'pc-nova', kind: 'character', name: 'Nova', createdAt: 1, token: { ...token(), bars: bars().map((b) => ({ ...b, max: 99 })) } };
    expect(run('addEntry', { entry }).reason).toMatch(/máximo/);
    expect(run('addEntry', { entry: { ...entry, token: { ...token(), bars: defaultToken('character').bars } } }).ok).toBe(true);
  });
});

// --- Projeção --------------------------------------------------------------------------

describe('o que cada um recebe (projeção)', () => {
  it('o mestre recebe tudo', () => {
    const state = table();
    expect(viewOf(state, gm)).toBe(state);
  });

  it('o jogador não recebe cenas em preparação, anotações secretas nem pastas de cenas', () => {
    const view = viewOf(table());
    expect(view.scenes.map((s) => s.id)).toEqual(['s1']);
    expect(view.scenes[0].notes?.map((n) => n.id)).toEqual(['n-pub']);
    expect(view.sceneFolders).toEqual([]);
  });

  it('fichas de NPC: só as que controla; de tokens, só o liberado', () => {
    const view = viewOf(table());
    expect(view.entries.find((e) => e.id === 'npc-orc')?.sheet).toBeUndefined();
    expect(view.entries.find((e) => e.id === 'npc-pet')?.sheet).toBeDefined();
    const tokens = view.scenes[0].tokens!;
    expect(tokens.find((t) => t.id === 't-orc')?.sheet).toBeUndefined();
    expect(tokens.find((t) => t.id === 't-orc2')?.sheet).toEqual({ inventory: [] });
  });

  it('ações: só as dele; anotações pessoais dos outros personagens somem', () => {
    const view = viewOf(table());
    expect(view.entries.filter((e) => e.kind === 'automation').map((e) => e.id)).toEqual(['act-ana']);
    expect(view.entries.find((e) => e.id === 'pc-bia')?.sheet?.notes).toEqual([]);
    expect(view.entries.find((e) => e.id === 'pc-ana')?.sheet?.notes).toHaveLength(1);
  });

  it('lore: só pastas reveladas; NPCs da mesa sem a ficha base', () => {
    const items = [
      { id: 'pasta-publica', type: 'folder', name: 'Pública', parentId: null, createdAt: 0, updatedAt: 0 },
      { id: 'doc-publico', type: 'document', name: 'Lenda', parentId: 'pasta-publica', createdAt: 0, updatedAt: 0 },
      { id: 'doc-secreto', type: 'document', name: 'Plano do vilão', parentId: null, createdAt: 0, updatedAt: 0 },
      { id: 'bestia', type: 'npc', name: 'Dragão', parentId: null, createdAt: 0, updatedAt: 0, sheet: { labels: ['fraqueza: gelo'] } },
    ] as never[];
    const ref = { id: 'ref', kind: 'npc', name: 'Dragão', createdAt: 0, worldNpcId: 'bestia' } as TableEntry;
    const hidden = { ...table(), entries: [...table().entries, ref] };
    // NPC do bestiário fora do mapa: o jogador nem sabe que ele está na mesa
    expect(projectLore(items, viewOf(hidden), ana).map((i) => i.id).sort()).toEqual(['doc-publico', 'pasta-publica']);

    const state = withScene(hidden, { tokens: [{ id: 't-dragao', entryId: 'ref', x: 10, y: 10 }] });
    const lore = projectLore(items, viewOf(state), ana);
    expect(lore.map((i) => i.id).sort()).toEqual(['bestia', 'doc-publico', 'pasta-publica']);
    expect(lore.find((i) => i.id === 'bestia')?.sheet).toBeUndefined();
    expect(projectLore(items, state, gm)).toHaveLength(4);
  });

  it('Lore do jogador: Raças para a ficha e cartão dos itens que ele tem, fora da árvore e sem o resto', () => {
    const base = { createdAt: 0, updatedAt: 0 };
    const items: WorldItem[] = [
      { ...base, id: 'pasta-secreta', type: 'folder', name: 'Segredos', parentId: null },
      { ...base, id: 'elfo', type: 'race', name: 'Elfo', parentId: 'pasta-secreta', traits: ['Visão no escuro'], statusMods: { 'status-mind': 2 }, maleBlobId: 'img' },
      { ...base, id: 'adaga', type: 'item', name: 'Adaga', parentId: 'pasta-secreta', tags: [], description: 'Cega', blobId: 'img2' },
      { ...base, id: 'moeda', type: 'item', name: 'Moeda', parentId: 'pasta-secreta' },
      { ...base, id: 'tesouro', type: 'item', name: 'Tesouro secreto', parentId: 'pasta-secreta' },
      { ...base, id: 'plano', type: 'document', name: 'Plano do mestre', parentId: 'pasta-secreta', content: 'traição' },
    ];
    const state = withScene(table(), { drops: [{ id: 'd', x: 100, y: 100, item: { id: 'x', itemId: 'moeda' } }] });
    state.entries = state.entries.map((e) => (e.id === 'pc-ana' ? { ...e, sheet: { ...(e.sheet as object), inventory: [{ id: 'l', itemId: 'adaga' }] } as never } : e));
    const lore = projectLore(items, viewOf(state), ana);

    expect(lore.map((i) => i.id).sort()).toEqual(['adaga', 'elfo', 'moeda']);
    expect(lore.every((i) => i.parentId === null)).toBe(true);
    expect(lore.find((i) => i.id === 'elfo')).toMatchObject({ traits: ['Visão no escuro'], statusMods: { 'status-mind': 2 } });
    expect(lore.find((i) => i.id === 'elfo')?.maleBlobId).toBeUndefined();
    expect(lore.find((i) => i.id === 'adaga')).toMatchObject({ description: 'Cega', blobId: 'img2' });
    expect(JSON.stringify(lore)).not.toContain('traição');
  });

  it('documento no chão: o jogador que o vê recebe o texto e a imagem, mesmo em pasta secreta; fora da visão, não', () => {
    const base = { createdAt: 0, updatedAt: 0 };
    const items: WorldItem[] = [
      { ...base, id: 'pasta-secreta', type: 'folder', name: 'Segredos', parentId: null },
      { ...base, id: 'carta', type: 'document', name: 'Carta do barão', parentId: 'pasta-secreta', content: '<p>Venha sozinho.</p><img data-blob-id="selo">', blobId: 'lacre' },
      { ...base, id: 'plano', type: 'document', name: 'Plano do mestre', parentId: 'pasta-secreta', content: 'traição' },
    ];
    const docDrop = { id: 'd', kind: 'document' as const, x: 100, y: 100, item: { id: 'x', itemId: 'carta' } };
    const lore = projectLore(items, viewOf(withScene(table(), { drops: [docDrop] })), ana);
    expect(lore).toEqual([
      { ...base, id: 'carta', type: 'document', name: 'Carta do barão', parentId: null, content: '<p>Venha sozinho.</p><img data-blob-id="selo">', blobId: 'lacre' },
    ]);
    // A imagem do token e as do texto entram nos arquivos que o jogador pode baixar
    expect([...collectBlobIds(lore)].sort()).toEqual(['lacre', 'selo']);
    // Na névoa, longe de todos: o jogador não recebe o documento
    const fogged = withScene(table(), { fog: { enabled: true }, drops: [{ ...docDrop, x: 99_000, y: 99_000 }] });
    expect(projectLore(items, viewOf(fogged), ana)).toEqual([]);
    // Na camada do Mestre: também não
    expect(projectLore(items, viewOf(withScene(table(), { drops: [{ ...docDrop, layer: 'gm' }] })), ana)).toEqual([]);
  });

  it('item citado em ficha que o jogador não recebe não vaza', () => {
    const items: WorldItem[] = [{ createdAt: 0, updatedAt: 0, id: 'chave', type: 'item', name: 'Chave da masmorra', parentId: null }];
    const state = table();
    state.entries = state.entries.map((e) => (e.id === 'npc-orc' ? { ...e, sheet: { ...(e.sheet as object), inventory: [{ id: 'l', itemId: 'chave' }] } as never } : e));
    state.scenes = state.scenes.map((s) => (s.id === 's1' ? { ...s, tokens: s.tokens!.filter((tk) => tk.entryId !== 'npc-orc') } : s));
    expect(projectLore(items, viewOf(state), ana)).toEqual([]);
  });
});

describe('quem controla um NPC do bestiário grava a ficha base', () => {
  const npc: WorldItem = { id: 'bestia', type: 'npc', name: 'Lobo', parentId: 'pasta', createdAt: 0, updatedAt: 0 };
  const ctx = (state: TableState, viewer = ana): RuleContext => ({ state, viewer, userName: 'Ana', now: 1, full: false, world, playerScene: () => null });
  const withRef = (controller?: string) => {
    const state = table();
    state.entries = [...state.entries, { id: 'ref', kind: 'npc', name: 'Lobo', createdAt: 0, worldNpcId: 'bestia', ...(controller && { controllerUserId: controller }) }];
    return state;
  };

  it('só quem controla, e só ficha, barras, etiquetas e ações: nome e pasta não mudam', () => {
    const bars = npcTokenOf(npc).bars.map((b) => ({ ...b, value: 1 }));
    const change = controlledNpcChange(ctx(withRef('u-ana')), npc, { bars });
    expect(change.ok).toBe(true);
    if (!change.ok) return;
    expect(change.payload.token?.bars[0].value).toBe(1);
    expect(change.payload.name).toBe('Lobo');
    expect(change.payload.parentId).toBe('pasta');
    expect(controlledNpcChange(ctx(withRef()), npc, { bars }).ok).toBe(false);
    expect(controlledNpcChange(ctx(withRef('u-bia')), npc, { bars }).ok).toBe(false);
  });

  it('o máximo das barras de status continua sendo só do mestre', () => {
    const bars = npcTokenOf(npc).bars.map((b) => ({ ...b, max: 999 }));
    const change = controlledNpcChange(ctx(withRef('u-ana')), npc, { bars });
    expect(change.ok).toBe(false);
  });
});

describe('névoa: o jogador só recebe o que algum token enxerga', () => {
  /**
   * Ana (100, 100) enxerga 840 px; as paredes em x = 300 escondem o lado direito. Os NPCs ficam
   * sem visão (padrão): token com visão ligada revela o mapa ao grupo, como no front-end.
   */
  const blind = (e: TableEntry): TableEntry => (e.kind === 'npc' ? { ...e, token: { ...token(), vision: { enabled: false, range: 18 } } } : e);
  const fogged = () =>
    withScene(
      {
        ...table(),
        entries: [...table().entries.map(blind), { id: 'som', kind: 'sound', name: 'Tema do chefe', createdAt: 1 } as TableEntry],
      },
      {
        fog: { enabled: true },
        walls: [
          { id: 'w1', kind: 'line', points: [{ x: 300, y: -1000 }, { x: 300, y: 400 }] },
          { id: 'd1', kind: 'door', points: [{ x: 300, y: 400 }, { x: 300, y: 500 }], open: false },
          { id: 'w2', kind: 'line', points: [{ x: 300, y: 500 }, { x: 300, y: 2000 }] },
          { id: 'd-longe', kind: 'door', points: [{ x: 800, y: 100 }, { x: 800, y: 200 }], open: false },
        ],
        notes: [
          { id: 'n-perto', x: 150, y: 150, title: 'Placa', text: '', color: '#facc15', gmOnly: false },
          { id: 'n-longe', x: 600, y: 150, title: 'Mapa do tesouro', text: '', color: '#facc15', gmOnly: false },
        ],
        drops: [
          { id: 'drop-perto', x: 150, y: 150, item: { id: 'i1', itemId: 'x' } },
          { id: 'drop-longe', x: 600, y: 150, item: { id: 'i2', itemId: 'y' } },
        ],
        effects: [
          { id: 'fx-perto', kind: 'explosion', color: '#ef4444', from: { x: 150, y: 150 }, to: { x: 160, y: 160 }, seed: 1, scale: 1 },
          { id: 'fx-longe', kind: 'explosion', color: '#ef4444', from: { x: 600, y: 150 }, to: { x: 610, y: 160 }, seed: 1, scale: 1 },
        ],
      },
    );

  it('tokens, anotações, itens e efeitos sob a névoa não são enviados', () => {
    const view = viewOf(fogged());
    const [scene] = view.scenes;
    expect(scene.tokens?.map((t) => t.id)).toEqual(['t-ana']);
    expect(scene.notes?.map((n) => n.id)).toEqual(['n-perto']);
    expect(scene.drops?.map((d) => d.id)).toEqual(['drop-perto']);
    expect(scene.effects?.map((f) => f.id)).toEqual(['fx-perto']);
    expect(JSON.stringify(view)).not.toMatch(/Mapa do tesouro|drop-longe|t-orc/);
  });

  it('paredes não vão ao jogador (revelariam a planta): só as portas vistas, e os polígonos à parte', () => {
    const state = fogged();
    expect(viewOf(state).scenes[0].walls?.map((w) => w.id)).toEqual(['d1']);
    expect(playerVision(ana, sceneOf(state))).toHaveLength(1);
    expect(playerVision(gm, sceneOf(state))).toBeNull();
    // Sem névoa: as paredes da camada vão (o mapa todo está à vista), sem polígonos
    expect(viewOf(table()).scenes[0].walls).toHaveLength(2);
    expect(playerVision(ana, sceneOf(table()))).toBeNull();
  });

  it('NPC fora da vista e sons não são enviados; o NPC que controla, sim', () => {
    const ids = viewOf(fogged()).entries.map((e) => e.id);
    expect(ids).not.toContain('npc-orc');
    expect(ids).not.toContain('som');
    expect(ids).toContain('npc-pet');
    expect(viewOf(fogged(), gm).entries.map((e) => e.id)).toContain('som');
  });

  it('o token que entra na visão passa a ser enviado', () => {
    const state = fogged();
    const tokens = state.scenes[0].tokens?.map((t) => (t.id === 't-orc' ? { ...t, x: 200 } : t));
    const moved = withScene(state, { tokens });
    expect(viewOf(moved).scenes[0].tokens?.map((t) => t.id)).toEqual(['t-ana', 't-orc']);
    expect(viewOf(moved).entries.map((e) => e.id)).toContain('npc-orc');
  });

  it('eventos: só da cena aberta; efeitos só se visíveis; o mestre recebe todos', () => {
    const view = sceneOf(fogged());
    const fx = (x: number) => ({
      kind: 'fx' as const,
      sceneId: 's1',
      fx: { kind: 'bolt', color: '#fff', from: { x, y: 150 }, to: { x, y: 160 }, seed: 1, scale: 1 },
    });
    expect(eventVisibleTo({ kind: 'ping', sceneId: 's2', x: 0, y: 0 }, ana, view)).toBe(false);
    expect(eventVisibleTo({ kind: 'ping', sceneId: 's1', x: 600, y: 150 }, ana, view)).toBe(true);
    expect(eventVisibleTo(fx(150), ana, view)).toBe(true);
    expect(eventVisibleTo(fx(600), ana, view)).toBe(false);
    expect(eventVisibleTo(fx(600), gm, null)).toBe(true);
  });
});

// --- Rolagem no servidor -----------------------------------------------------------------

describe('rolagem no servidor', () => {
  const fixed = () => 0.5; // cada d12 = 7
  const roll = (attributes: string[] = [], extra = {}) => ({ dice: '2d12' as const, modifier: 1, attributes, ...extra });

  it('recalcula o modificador com os níveis atuais da ficha', () => {
    const result = performRoll(table(), { sheetId: 'pc-ana', roll: roll(['forca', 'medo']), label: 'Golpe', icon: 'swords' }, ana, 'Ana', 1, 'm', fixed);
    expect(result.ok && result.message.roll).toMatchObject({ rolls: [7, 7], modifier: 2, total: 16, outcome: 'partial' });
  });

  it('não rola por ficha de outra conta', () => {
    const result = performRoll(table(), { sheetId: 'pc-bia', roll: roll(), label: '', icon: '' }, ana, 'Ana', 1, 'm', fixed);
    expect(result.ok).toBe(false);
  });

  it('Aspecto mágico gasta o Custo escolhido (até o modificador total); sem Espírito suficiente, não rola', () => {
    const ok = performRoll(table(), { sheetId: 'pc-ana', roll: roll(['fogo'], { spirit: 3 }), label: 'Bola de fogo', icon: '' }, ana, 'Ana', 1, 'm', fixed);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      // Fogo soma o nível (4) ao fixo (1); gasta os 3 escolhidos
      expect(ok.message.roll).toMatchObject({ modifier: 5, mana: 3 });
      expect(ok.commands[0]).toMatchObject({ type: 'updateEntry', payload: { entryId: 'pc-ana' } });
    }
    // Custo acima do modificador total (5): o servidor limita
    const capped = performRoll(table(), { sheetId: 'pc-ana', roll: roll(['fogo'], { spirit: 40 }), label: '', icon: '' }, ana, 'Ana', 1, 'm', fixed);
    expect(capped.ok && capped.message.roll?.mana).toBe(5);
    const state = table();
    state.entries[0] = { ...state.entries[0], token: token(1) };
    const refused = performRoll(state, { sheetId: 'pc-ana', roll: roll(['fogo'], { spirit: 2 }), label: '', icon: '' }, ana, 'Ana', 1, 'm', fixed);
    expect(refused.ok).toBe(false);
  });

  describe('itens, estudos e NPC do bestiário', () => {
    const itemTag = 'item:linha:afiada';
    /** Ana com a Espada (do mundo) equipada, personalizada com uma etiqueta de nível 2, e um estudo. */
    function armed(): TableState {
      const state = table();
      state.entries[0] = {
        ...state.entries[0],
        sheet: {
          ...(state.entries[0].sheet as object),
          inventory: [{ id: 'linha', itemId: 'espada', equipped: true, tags: [{ id: 'afiada', text: 'Afiada', color: '#ff0000', level: 2 }] }],
          studies: [{ id: 'esgrima', text: 'Esgrima', sa: 2, sn: 3 }],
        } as never,
      };
      return state;
    }
    const go = (request: Parameters<typeof performRoll>[1], state = armed(), random = fixed) => performRoll(state, request, ana, 'Ana', 1, 'm', random, world);

    it('etiqueta de item: fora do total por padrão, mas aparece; com addItems, soma', () => {
      const out = go({ sheetId: 'pc-ana', roll: roll([itemTag]), label: '', icon: '' });
      expect(out.ok && out.message.roll).toMatchObject({ modifier: 1, itemModifier: 2, itemsAdded: false, total: 15 });
      const added = go({ sheetId: 'pc-ana', roll: roll([itemTag], { addItems: true }), label: '', icon: '' });
      expect(added.ok && added.message.roll).toMatchObject({ modifier: 3, itemsAdded: true, total: 17 });
    });

    it('etiqueta de item ligada como penalidade subtrai', () => {
      const out = go({ sheetId: 'pc-ana', roll: roll([`-${itemTag}`], { addItems: true }), label: '', icon: '' });
      expect(out.ok && out.message.roll?.modifier).toBe(-1);
    });

    it('item não equipado não vale, mesmo que o cliente mande a etiqueta', () => {
      const state = armed();
      (state.entries[0].sheet as { inventory: { equipped: boolean }[] }).inventory[0].equipped = false;
      const out = go({ sheetId: 'pc-ana', roll: roll([itemTag], { addItems: true }), label: '', icon: '' }, state);
      expect(out.ok && out.message.roll).toMatchObject({ modifier: 1, itemModifier: 0 });
    });

    /** A ficha depois de aplicar o que a rolagem gravou (só os itens que mudaram, `patchSheet.lists`). */
    const savedSheet = (out: ReturnType<typeof go>, state = armed()) => {
      if (!out.ok) return undefined;
      const save = out.commands.find((c) => c.type === 'patchSheet');
      if (!save) return undefined;
      return normalizeSheet(applyCommand(state, save).entries.find((e) => e.id === 'pc-ana')?.sheet);
    };
    const chatOf = (out: ReturnType<typeof go>) =>
      out.ok ? out.commands.filter((c) => c.type === 'addChatMessage').map((c) => (c.payload as { message: { text?: string } }).message.text) : [];

    it('estudo livre que completa o SN cria o Aspecto no tema da mesma posição e avisa no chat', () => {
      const out = go({ sheetId: 'pc-ana', roll: roll(), label: '', icon: '', studies: ['esgrima'] });
      expect(out.ok).toBe(true);
      const sheet = savedSheet(out);
      // SA 2 + 1 = 3 = SN: nasce "Esgrima" nível 1 no primeiro tema, e o estudo passa a treiná-lo
      expect(sheet?.themes[0].tags.at(-1)).toMatchObject({ text: 'Esgrima', level: 1 });
      expect(sheet?.studies[0]).toMatchObject({ sa: 0, tagId: sheet?.themes[0].tags.at(-1)?.id });
      expect(chatOf(out)).toContain('⭐ Novo Aspecto: Esgrima (nível 1)!');
    });

    it('id do Aspecto novo é curto mesmo com id de estudo longo (vindo do cliente)', () => {
      const state = armed();
      const longId = 'e'.repeat(64);
      (state.entries[0].sheet as { studies: object[] }).studies = [{ id: longId, text: 'Esgrima', sa: 2, sn: 3 }];
      const created = savedSheet(go({ sheetId: 'pc-ana', roll: roll(), label: '', icon: '', studies: [longId] }, state), state)?.themes[0].tags.at(-1);
      expect(created?.text).toBe('Esgrima');
      expect(created?.id.length).toBeLessThanOrEqual(64);
    });

    it('estudo ligado treina só por usar o Aspecto, e o Aspecto sobe de nível', () => {
      const state = armed();
      // Força (nível 3): SN 18; com SA 17, um sucesso basta
      (state.entries[0].sheet as { studies: object[] }).studies = [{ id: 'esgrima', text: 'Força', sa: 17, sn: 0, tagId: 'forca' }];
      const out = go({ sheetId: 'pc-ana', roll: roll(['forca']), label: '', icon: '' }, state);
      const sheet = savedSheet(out, state);
      expect(sheet?.themes[0].tags.find((t) => t.id === 'forca')?.level).toBe(4);
      expect(sheet?.studies[0].sa).toBe(0);
      expect(chatOf(out)).toContain('⭐ Força subiu para o nível 4!');
    });

    it('grava só os itens que mudaram: a edição do mestre no mesmo tema não é desfeita', () => {
      const state = armed();
      (state.entries[0].sheet as { studies: object[] }).studies = [{ id: 'esgrima', text: 'Força', sa: 17, sn: 0, tagId: 'forca' }];
      const out = go({ sheetId: 'pc-ana', roll: roll(['forca']), label: '', icon: '' }, state);
      const save = out.ok ? out.commands.find((c) => c.type === 'patchSheet') : undefined;
      expect(save?.payload).toEqual({
        sheetId: 'pc-ana',
        patch: {},
        lists: {
          themes: { edit: [{ id: 'theme-1', lists: { tags: { edit: [{ id: 'forca', set: { level: 4 } }] } } }] },
          studies: { edit: [{ id: 'esgrima', set: { sa: 0 } }] },
        },
      });
      // O mestre renomeou o tema e criou uma relação enquanto a rolagem acontecia
      const edited = armed();
      const pc = edited.entries[0].sheet as { themes: { name: string }[]; relations: object[] };
      pc.themes[0].name = 'Mercenária';
      pc.relations = [{ id: 'rei', name: 'Rei', level: 1, description: '' }];
      const after = savedSheet(out, edited);
      expect(after?.themes[0].name).toBe('Mercenária');
      expect(after?.themes[0].tags.find((t) => t.id === 'forca')?.level).toBe(4);
      expect(after?.relations).toHaveLength(1);
    });

    it('3d6 não treina estudo nem soma etiqueta', () => {
      const out = go({ sheetId: 'pc-ana', roll: { dice: '3d6', modifier: 0, attributes: ['esgrima', itemTag], addItems: true }, label: '', icon: '', studies: ['esgrima'] });
      expect(out.ok && out.commands.map((c) => c.type)).toEqual(['addChatMessage']);
    });

    it('NPC do bestiário usa a ficha do mundo, e o gasto de Mana vai para o mundo', () => {
      const lobo: WorldItem = {
        id: 'lobo',
        type: 'npc',
        name: 'Lobo',
        parentId: null,
        createdAt: 0,
        updatedAt: 0,
        sheet: { themes: [{ id: 't', name: 'Fera', tags: [{ id: 'garra', text: 'Garra', level: 2, magic: true }], flaws: [], goal: '', goalProgress: 0, goalAbandon: 0 }] } as never,
      };
      const state = table();
      state.entries.push({ id: 'ref', kind: 'npc', name: 'Lobo', createdAt: 0, worldNpcId: 'lobo', controllerUserId: 'u-ana' });
      const out = performRoll(state, { sheetId: 'ref', roll: roll(['garra'], { spirit: 2 }), label: '', icon: '' }, ana, 'Ana', 1, 'm', fixed, new WorldView((id) => (id === 'lobo' ? lobo : null)));
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      expect(out.message.roll).toMatchObject({ modifier: 3, mana: 2 });
      expect(out.world?.item.id).toBe('lobo');
      // Espírito padrão (12) − 2 de Custo
      expect(out.world?.token.bars.find((b) => b.id === 'status-spirit')?.value).toBe(10);
    });
  });

  it('sem gerador de números aleatórios, a rolagem do servidor não acontece (nunca cai no Math.random)', () => {
    // @ts-expect-error o gerador é obrigatório no servidor
    expect(() => rollDice({ dice: '2d12', modifier: 0 })).toThrow(/gerador/);
    expect(rollDice({ dice: '2d12', modifier: 0 }, () => 0).rolls).toEqual([1, 1]);
  });

  it('o sorteio fica entre 1 e o número de faces', () => {
    for (const r of [0, 0.999999]) {
      const result = performRoll(table(), { roll: { dice: '3d6', modifier: 0 }, label: '', icon: '' }, gm, 'Mestre', 1, 'm', () => r);
      expect(result.ok && result.message.roll?.rolls.every((d) => d >= 1 && d <= 6)).toBe(true);
    }
  });
});
