import { Point } from '../../../core/models/geometry.model';
import { ChatMessage, DoorWall, DroppedItem, MapNote, Stroke, TableEntry, defaultToken } from '../../../core/models/table-session.model';
import { createMask, markPolygons } from '../utils/fog-memory';
import { wallsToSegments } from '../utils/visibility';
import {
  FogView,
  chatVisibleTo,
  isPointVisible,
  sameVisionSources,
  visibleChat,
  visibleDoorsFor,
  visibleDropsFor,
  visibleNotesFor,
  visibleStrokesFor,
  visibleTokensFor,
  visionPolygonsOf,
  visionSourcesOf,
} from './player-view';
import { resolveToken } from './tokens';

const square = (x: number, y: number, size: number): Point[] => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];
/** Névoa ligada; os tokens enxergam só o quadrado 0–100. */
const fog: FogView = { enabled: true, polygons: [square(0, 0, 100)], explored: null };
const entry = (kind: TableEntry['kind']): TableEntry => ({ id: kind, kind, name: kind, createdAt: 0 });
const token = (kind: TableEntry['kind'], x: number) =>
  resolveToken({ id: `${kind}-${x}`, entryId: kind, x, y: 50 }, entry(kind), defaultToken(kind));
const note = (id: string, x: number, gmOnly = false): MapNote => ({ id, x, y: 50, title: '', text: '', color: '', gmOnly });

describe('o que cada papel vê', () => {
  it('sem névoa, tudo é visível', () => {
    expect(isPointVisible({ x: 999, y: 999 }, { ...fog, enabled: false })).toBe(true);
    expect(isPointVisible({ x: 999, y: 999 }, fog)).toBe(false);
  });

  it('jogador não vê NPCs fora da visão; personagens sempre aparecem; o mestre vê tudo', () => {
    const tokens = [token('npc', 50), token('npc', 500), token('character', 500)];
    expect(visibleTokensFor(tokens, 'player', fog, 70).map((t) => t.placement.id)).toEqual(['npc-50', 'character-500']);
    expect(visibleTokensFor(tokens, 'gm', fog, 70)).toBe(tokens);
  });

  it('token grande aparece se qualquer parte dele estiver na visão, mesmo com o centro na névoa', () => {
    const npcAt = (id: string, x: number, size: number) =>
      resolveToken({ id, entryId: 'npc', x, y: 50, size }, entry('npc'), defaultToken('npc'));
    // Centro em x=150, fora do quadrado 0–100; grade de 70 px
    const big = npcAt('grande', 150, 3); // raio 105: a borda entra na visão
    const small = npcAt('pequeno', 150, 1); // raio 35: fica todo na névoa
    expect(visibleTokensFor([big, small], 'player', fog, 70).map((t) => t.placement.id)).toEqual(['grande']);
  });

  it('jogador não vê anotações só do mestre nem fora da visão, mas lembra as exploradas', () => {
    const notes = [note('visivel', 50), note('segredo', 50, true), note('longe', 500)];
    expect(visibleNotesFor(notes, 'player', fog).map((n) => n.id)).toEqual(['visivel']);
    const explored = createMask(1000, 1000);
    markPolygons(explored, [square(400, 0, 200)]);
    expect(visibleNotesFor(notes, 'player', { ...fog, explored }).map((n) => n.id)).toEqual(['visivel', 'longe']);
    expect(visibleNotesFor(notes, 'gm', fog)).toBe(notes);
  });

  it('camada do Mestre: o jogador não vê tokens nem itens dela (com ou sem névoa); o mestre vê', () => {
    const secret = resolveToken({ id: 'emboscada', entryId: 'npc', x: 50, y: 50, layer: 'gm' }, entry('npc'), defaultToken('npc'));
    const hiddenPc = resolveToken({ id: 'pc-gm', entryId: 'character', x: 50, y: 50, layer: 'gm' }, entry('character'), defaultToken('character'));
    const prop = resolveToken({ id: 'arvore', entryId: 'npc', x: 50, y: 50, layer: 'map' }, entry('npc'), defaultToken('npc'));
    const tokens = [secret, hiddenPc, prop, token('npc', 50)];
    const noFog = { ...fog, enabled: false };
    expect(visibleTokensFor(tokens, 'player', noFog, 70).map((t) => t.placement.id)).toEqual(['arvore', 'npc-50']);
    expect(visibleTokensFor(tokens, 'player', fog, 70).map((t) => t.placement.id)).toEqual(['arvore', 'npc-50']);
    expect(visibleTokensFor(tokens, 'gm', fog, 70)).toBe(tokens);
    const drops: DroppedItem[] = [
      { id: 'bau', x: 50, y: 50, layer: 'gm', item: { id: 'i1', itemId: 'x' } },
      { id: 'moeda', x: 50, y: 50, item: { id: 'i2', itemId: 'x' } },
    ];
    expect(visibleDropsFor(drops, 'player', noFog).map((d) => d.id)).toEqual(['moeda']);
    expect(visibleDropsFor(drops, 'player', fog).map((d) => d.id)).toEqual(['moeda']);
    expect(visibleDropsFor(drops, 'gm', fog)).toBe(drops);
  });

  it('desenhos: só os do andar (sem andar = térreo); o jogador não vê os da camada do Mestre', () => {
    const stroke = (id: string, extra: Partial<Stroke> = {}): Stroke => ({ id, points: [], color: '#fff', width: 4, opacity: 1, ...extra });
    const strokes = [stroke('antigo'), stroke('andar1', { level: 1 }), stroke('segredo', { layer: 'gm' }), stroke('mapa', { layer: 'map' })];
    expect(visibleStrokesFor(strokes, 'player', 0).map((s) => s.id)).toEqual(['antigo', 'mapa']);
    expect(visibleStrokesFor(strokes, 'gm', 0).map((s) => s.id)).toEqual(['antigo', 'segredo', 'mapa']);
    expect(visibleStrokesFor(strokes, 'gm', 1).map((s) => s.id)).toEqual(['andar1']);
  });

  it('portas: o jogador vê as que algum token enxerga ou que já explorou', () => {
    const door = (id: string, x: number): DoorWall => ({ id, kind: 'door', points: [{ x, y: 50 }, { x: x + 10, y: 50 }], open: false });
    const doors = [door('perto', 50), door('longe', 500)];
    const seenNow = (d: DoorWall) => isPointVisible(d.points[0], fog);
    expect(visibleDoorsFor(doors, 'player', fog, seenNow).map((d) => d.id)).toEqual(['perto']);
    expect(visibleDoorsFor(doors, 'gm', fog, seenNow)).toBe(doors);
  });
});

describe('origens e polígonos de visão', () => {
  const withVision = (id: string, x: number, enabled: boolean, level?: number) =>
    resolveToken({ id, entryId: 'character', x, y: 50, level }, entry('character'), {
      ...defaultToken('character'),
      vision: { enabled, range: 3 },
    });

  it('tokens da camada do Mestre não dão visão (são secretos)', () => {
    const secret = resolveToken({ id: 'gm', entryId: 'character', x: 10, y: 50, layer: 'gm' }, entry('character'), {
      ...defaultToken('character'),
      vision: { enabled: true, range: 3 },
    });
    expect(visionSourcesOf([secret, withVision('a', 10, true)], 0, 70)).toHaveLength(1);
  });

  it('só tokens da camada com visão ligada; alcance de metros para px', () => {
    const tokens = [withVision('a', 10, true), withVision('b', 20, false), withVision('c', 30, true, 1)];
    // 3 m = 2 quadrados de 1,5 m; grade de 70 px
    expect(visionSourcesOf(tokens, 0, 70)).toEqual([{ x: 10, y: 50, range: 140 }]);
    expect(visionSourcesOf(tokens, 1, 70).map((s) => s.x)).toEqual([30]);
  });

  it('igualdade por valor das origens', () => {
    const a = [{ x: 1, y: 2, range: 3 }];
    expect(sameVisionSources(a, [{ x: 1, y: 2, range: 3 }])).toBe(true);
    expect(sameVisionSources(a, [{ x: 1, y: 2, range: 4 }])).toBe(false);
    expect(sameVisionSources(a, [])).toBe(false);
  });

  it('a parede bloqueia a visão', () => {
    const segments = wallsToSegments([{ id: 'w', kind: 'line', points: [{ x: 100, y: -500 }, { x: 100, y: 500 }] }]);
    const [poly] = visionPolygonsOf([{ x: 0, y: 0, range: 300 }], segments);
    const view: FogView = { enabled: true, polygons: [poly], explored: null };
    expect(isPointVisible({ x: 50, y: 0 }, view)).toBe(true);
    expect(isPointVisible({ x: 150, y: 0 }, view)).toBe(false);
  });
});

describe('mensagens privadas do chat', () => {
  const msg = (id: string, userId: string, to?: string): ChatMessage => ({ id, at: 0, userId, author: userId, role: 'player', text: 'oi', ...(to && { to }) });
  const chat = [msg('pub', 'ana'), msg('ana-bia', 'ana', 'bia'), msg('mestre-ana', 'gm', 'ana')];

  it('a pública vai a todos; a privada só a quem enviou e a quem recebe', () => {
    expect(visibleChat(chat, 'ana').map((m) => m.id)).toEqual(['pub', 'ana-bia', 'mestre-ana']);
    expect(visibleChat(chat, 'bia').map((m) => m.id)).toEqual(['pub', 'ana-bia']);
    expect(visibleChat(chat, 'caio').map((m) => m.id)).toEqual(['pub']);
  });

  it('o mestre não vê a privada entre dois jogadores', () => {
    expect(chatVisibleTo(chat[1], 'gm')).toBe(false);
    expect(visibleChat(chat, 'gm').map((m) => m.id)).toEqual(['pub', 'mestre-ana']);
  });

  it('nada escondido: devolve o mesmo array', () => {
    const open = [msg('a', 'ana'), msg('b', 'ana', 'bia')];
    expect(visibleChat(open, 'ana')).toBe(open);
  });
});
