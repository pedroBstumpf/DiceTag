import { ChatMessage, STREAMER_DEFAULTS, TableState, withStatusBars } from '../../../core/models/table-session.model';
import { normalizeStreamer, setStreamer, streamerFocuses, streamerSnapshot } from './streamer';
import { ResolvedToken } from './tokens';

/** Token mínimo da cena (só o que as regras do streamer leem). */
function token(id: string, entryId: string, kind: 'character' | 'npc', x: number, y: number, value = 12): ResolvedToken {
  const bars = withStatusBars([]).map((b) => (b.id === 'status-body' ? { ...b, value } : b));
  return {
    placement: { id, entryId, x, y },
    entry: { id: entryId, kind, name: entryId, createdAt: 0 },
    name: entryId,
    linked: kind === 'character',
    size: 1,
    vision: { enabled: false, range: 18 },
    speed: 2,
    bars,
    tags: [],
  };
}

const roll = (id: string, sheetId?: string): ChatMessage => ({
  id,
  at: 0,
  userId: 'u',
  author: 'Ana',
  role: 'player',
  roll: { action: 'Golpe', icon: 'swords', dice: '2d12', rolls: [6, 7], modifier: 0, total: 13, outcome: 'partial' },
  ...(sheetId && { sheetId }),
});

function table(extra: Partial<TableState> = {}): TableState {
  return { scenes: [{ id: 's1', name: 'Cena', gridSize: 70, showGrid: true, tokens: [] }], activeSceneId: 's1', entries: [], ...extra };
}

describe('Modo Streamer: configuração', () => {
  it('mesa antiga sem configuração usa os padrões', () => {
    expect(normalizeStreamer(undefined)).toEqual(STREAMER_DEFAULTS);
  });

  it('tempo limitado de 2 a 15 s e câmera desconhecida vira automática', () => {
    expect(normalizeStreamer({ holdSeconds: 99 }).holdSeconds).toBe(15);
    expect(normalizeStreamer({ holdSeconds: 0 }).holdSeconds).toBe(2);
    expect(normalizeStreamer({ camera: 'outra' as never }).camera).toBe('auto');
  });

  it('setStreamer grava; igual devolve o mesmo estado', () => {
    const settings = { ...STREAMER_DEFAULTS, camera: 'fixed' as const };
    const next = setStreamer(table(), { settings });
    expect(next.streamer?.camera).toBe('fixed');
    expect(setStreamer(next, { settings })).toBe(next);
  });
});

describe('Modo Streamer: acontecimentos', () => {
  const ana = token('t-ana', 'ana', 'character', 100, 200);
  const settings = STREAMER_DEFAULTS;

  it('sem retrato anterior (ou em outra cena), nada é novidade', () => {
    const state = table({ chat: [roll('m1', 'ana')] });
    expect(streamerFocuses(null, state, [ana], settings)).toEqual([]);
    const otherScene = { ...streamerSnapshot(table(), [ana]), sceneId: 'outra' };
    expect(streamerFocuses(otherScene, state, [ana], settings)).toEqual([]);
  });

  it('rolagem nova vai até o token de quem rolou; sem token, só o cartão', () => {
    const prev = streamerSnapshot(table({ chat: [roll('m0')] }), [ana]);
    const [withToken, withoutToken] = streamerFocuses(prev, table({ chat: [roll('m0'), roll('m1', 'ana'), roll('m2', 'sumiu')] }), [ana], settings);
    expect(withToken).toMatchObject({ kind: 'rolls', at: { x: 100, y: 200 }, label: 'Ana · Golpe' });
    expect(withoutToken.at).toBeNull();
    expect(withoutToken.message?.id).toBe('m2');
  });

  it('rolagem que não move a câmera ainda mostra o cartão; sem cartão nem câmera, fica de fora', () => {
    const prev = streamerSnapshot(table(), [ana]);
    const state = table({ chat: [roll('m1', 'ana')] });
    const noCamera = { ...settings, events: { ...settings.events, rolls: false } };
    expect(streamerFocuses(prev, state, [ana], noCamera)[0].at).toBeNull();
    expect(streamerFocuses(prev, state, [ana], { ...noCamera, showRolls: false })).toEqual([]);
  });

  it('item novo no chão da cena vira foco', () => {
    const drop = { id: 'd1', x: 50, y: 60, item: { id: 'i', itemId: 'espada', name: 'Espada' } };
    const prev = streamerSnapshot(table(), []);
    const state = table({ scenes: [{ id: 's1', name: 'Cena', gridSize: 70, showGrid: true, tokens: [], drops: [drop] }] });
    expect(streamerFocuses(prev, state, [], settings)).toEqual([{ kind: 'drops', at: { x: 50, y: 60 }, label: 'Espada no mapa' }]);
  });

  it('personagem que cai vira foco; quem já estava caído e NPCs, não', () => {
    const fallen = token('t-ana', 'ana', 'character', 100, 200, 0);
    const already = token('t-bia', 'bia', 'character', 0, 0, 0);
    const goblin = token('t-gob', 'gob', 'npc', 0, 0, 0);
    const prev = streamerSnapshot(table(), [ana, already, token('t-gob', 'gob', 'npc', 0, 0)]);
    expect(streamerFocuses(prev, table(), [fallen, already, goblin], settings)).toEqual([{ kind: 'down', at: { x: 100, y: 200 }, label: 'ana caiu!' }]);
  });

  it('token que anda vira foco no centro de quem andou; parado ou recém-colocado, não', () => {
    const bia = token('t-bia', 'bia', 'character', 0, 0);
    const prev = streamerSnapshot(table(), [ana, bia]);
    expect(streamerFocuses(prev, table(), [ana, bia], settings)).toEqual([]);
    const moved = [token('t-ana', 'ana', 'character', 200, 200), token('t-bia', 'bia', 'character', 100, 0), token('t-novo', 'novo', 'npc', 9, 9)];
    expect(streamerFocuses(prev, table(), moved, settings)).toEqual([{ kind: 'moves', at: { x: 150, y: 100 }, label: '', follow: 't-ana,t-bia' }]);
  });

  it('acontecimento desligado fica de fora', () => {
    const prev = streamerSnapshot(table(), [ana]);
    const off = { ...settings, events: { ...settings.events, down: false } };
    expect(streamerFocuses(prev, table(), [token('t-ana', 'ana', 'character', 100, 200, 0)], off)).toEqual([]);
  });
});
