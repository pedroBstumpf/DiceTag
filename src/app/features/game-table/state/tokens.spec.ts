import { Scene, TableEntry, TableState, TokenPlacement, TokenSettings, defaultToken } from '../../../core/models/table-session.model';
import { addEntry, assignEntry, removeEntry, setSoundMaster, updateEntry } from './entries';
import { findPlacement } from './helpers';
import {
  copyPlacement,
  moveToken,
  moveTokens,
  placeToken,
  removeToken,
  resolveToken,
  isTokenLocked,
  setTokenLock,
  setTokenOrder,
  setTokenPublic,
  setTokenTransform,
  transformOf,
  splitTokenPatch,
  updatePlacement,
} from './tokens';

const entry = (id: string, kind: TableEntry['kind'], extra: Partial<TableEntry> = {}): TableEntry => ({
  id,
  kind,
  name: id,
  createdAt: 0,
  ...extra,
});
const scene = (id: string, extra: Partial<Scene> = {}): Scene => ({ id, name: id, gridSize: 70, showGrid: true, tokens: [], ...extra });

function table(): TableState {
  return {
    scenes: [
      scene('a', { tokens: [{ id: 't1', entryId: 'pc', x: 0, y: 0 }] }),
      scene('b', { tokens: [{ id: 't2', entryId: 'npc', x: 10, y: 10, size: 2 }] }),
    ],
    activeSceneId: 'a',
    entries: [entry('pc', 'character'), entry('npc', 'npc'), entry('act', 'automation', { ownerEntryId: 'npc' })],
  };
}

describe('regra de vínculo dos tokens', () => {
  const settings: TokenSettings = { ...defaultToken('npc'), size: 1, blobId: 'img', speed: 3 };

  it('personagem usa sempre a ficha', () => {
    const t = resolveToken({ id: 't', entryId: 'pc', x: 0, y: 0, size: 4 }, entry('pc', 'character'), settings);
    expect(t.linked).toBe(true);
    expect(t.size).toBe(1);
  });

  it('NPC usa os valores do próprio token; imagem e velocidade vêm da ficha', () => {
    const vision = { enabled: true, range: 30 };
    const t = resolveToken({ id: 't', entryId: 'n', x: 0, y: 0, size: 4, name: 'Goblin 2', vision }, entry('n', 'npc'), settings);
    expect(t.linked).toBe(false);
    expect(t.size).toBe(4);
    expect(t.name).toBe('Goblin 2');
    expect(t.vision).toEqual(vision);
    expect(t.blobId).toBe('img');
    expect(t.speed).toBe(3);
  });

  it('token de NPC sem visão própria (antigo) usa a do NPC; personagem ignora a do token', () => {
    const own = { enabled: true, range: 30 };
    expect(resolveToken({ id: 't', entryId: 'n', x: 0, y: 0 }, entry('n', 'npc'), settings).vision).toEqual(settings.vision);
    expect(resolveToken({ id: 't', entryId: 'pc', x: 0, y: 0, vision: own }, entry('pc', 'character'), settings).vision).toEqual(
      settings.vision,
    );
  });

  it('splitTokenPatch: personagem grava tudo na ficha; NPC só a velocidade (a visão fica no token)', () => {
    const vision = { enabled: true, range: 9 };
    expect(splitTokenPatch('character', { size: 2, vision })).toEqual({ settings: { size: 2, vision }, placement: null });
    expect(splitTokenPatch('npc', { size: 2, vision })).toEqual({ settings: null, placement: { size: 2, vision } });
    expect(splitTokenPatch('npc', { vision })).toEqual({ settings: null, placement: { vision } });
    expect(splitTokenPatch('npc', { speed: 0 })).toEqual({ settings: { speed: 0 }, placement: null });
  });
});

describe('copiar e colar tokens', () => {
  const source: TokenPlacement = {
    id: 'orig',
    entryId: 'npc',
    x: 10,
    y: 20,
    level: 2,
    size: 2,
    name: 'Chefe',
    vision: { enabled: true, range: 30 },
    bars: [{ id: 'b', label: 'PV', value: 3, max: 10, color: '#f00' }],
    tags: [{ id: 't', text: 'Envenenado', color: '#0f0' }],
    sheetPublic: true,
  };

  it('copia tudo, com outro id, posição e camada', () => {
    const copy = copyPlacement(source, { id: 'novo', x: 100, y: 200, level: 1 });
    const { id: _a, x: _b, y: _c, level: _d, ...rest } = source;
    expect(copy).toMatchObject({ ...rest, id: 'novo', x: 100, y: 200, level: 1 });
  });

  it('colar no térreo não leva o andar do original', () => {
    expect(copyPlacement(source, { id: 'novo', x: 0, y: 0, level: 0 }).level).toBeUndefined();
  });

  it('cola na camada pedida (Tokens = sem o campo)', () => {
    expect(copyPlacement(source, { id: 'novo', x: 0, y: 0, level: 0, layer: 'gm' }).layer).toBe('gm');
    expect(copyPlacement({ ...source, layer: 'map' }, { id: 'novo', x: 0, y: 0, level: 0, layer: 'tokens' })).not.toHaveProperty('layer');
  });

  it('a cópia é independente: alterar uma não muda a outra', () => {
    const copy = copyPlacement(source, { id: 'novo', x: 0, y: 0, level: 0 });
    copy.bars![0].value = 0;
    copy.vision!.enabled = false;
    expect(source.bars![0].value).toBe(3);
    expect(source.vision!.enabled).toBe(true);
  });
});

describe('comandos: tokens', () => {
  it('placeToken acrescenta na cena pedida', () => {
    const s = placeToken(table(), { sceneId: 'b', placement: { id: 't3', entryId: 'pc', x: 1, y: 2 } });
    expect(s.scenes[1].tokens?.map((t) => t.id)).toEqual(['t2', 't3']);
  });

  it('mover um token troca só a cena que o contém', () => {
    const before = table();
    const after = moveToken(before, { placementId: 't2', x: 5, y: 6 });
    expect(findPlacement(after.scenes, 't2')).toMatchObject({ x: 5, y: 6 });
    expect(after.scenes[0]).toBe(before.scenes[0]);
    expect(moveToken(before, { placementId: 'nao-existe', x: 0, y: 0 })).toBe(before);
  });

  it('moveTokens move o grupo em um comando, em cenas diferentes se preciso', () => {
    const before = table();
    const after = moveTokens(before, {
      moves: [
        { placementId: 't1', x: 1, y: 2 },
        { placementId: 't2', x: 3, y: 4 },
        { placementId: 'nao-existe', x: 0, y: 0 },
      ],
    });
    expect(findPlacement(after.scenes, 't1')).toMatchObject({ x: 1, y: 2 });
    expect(findPlacement(after.scenes, 't2')).toMatchObject({ x: 3, y: 4 });
    expect(moveTokens(before, { moves: [] })).toBe(before);
  });

  it('updatePlacement mescla campos e setTokenPublic define o valor final (desligado = ausente)', () => {
    let s = updatePlacement(table(), { placementId: 't2', patch: { name: 'Chefe' } });
    expect(findPlacement(s.scenes, 't2')?.name).toBe('Chefe');
    s = setTokenPublic(s, { placementId: 't2', part: 'inventory', value: true });
    expect(findPlacement(s.scenes, 't2')?.inventoryPublic).toBe(true);
    // Dois "ligar" seguidos (duas pessoas ao mesmo tempo) não se anulam
    expect(setTokenPublic(s, { placementId: 't2', part: 'inventory', value: true })).toBe(s);
    s = setTokenPublic(s, { placementId: 't2', part: 'inventory', value: false });
    expect(findPlacement(s.scenes, 't2')?.inventoryPublic).toBeUndefined();
    expect(findPlacement(s.scenes, 't2')?.sheetPublic).toBeUndefined();
    expect(setTokenPublic(s, { placementId: 'nada', part: 'sheet', value: true })).toBe(s);
  });

  it('removeToken tira o token do mapa', () => {
    expect(findPlacement(removeToken(table(), { placementId: 't1' }).scenes, 't1')).toBeUndefined();
  });
});

describe('comandos: arquivos da mesa', () => {
  it('removeEntry apaga a ficha, as ações dela e os tokens dela em todas as cenas', () => {
    const s = removeEntry(table(), { entryId: 'npc' });
    expect(s.entries.map((e) => e.id)).toEqual(['pc']);
    expect(s.scenes[1].tokens).toEqual([]);
    expect(s.scenes[0].tokens?.length).toBe(1);
  });

  it('addEntry, updateEntry e volume mestre limitado a 0–1', () => {
    let s = addEntry(table(), { entry: entry('som', 'sound') });
    s = updateEntry(s, { entryId: 'som', patch: { volume: 0.3 } });
    expect(s.entries.find((e) => e.id === 'som')?.volume).toBe(0.3);
    expect(setSoundMaster(s, { volume: 3 }).soundMaster).toBe(1);
    expect(setSoundMaster(s, { volume: -1 }).soundMaster).toBe(0);
  });
});

describe('ordem, trava e transformação do token', () => {
  const three = (): TableState => ({
    scenes: [scene('a', { tokens: ['t1', 't2', 't3'].map((id) => ({ id, entryId: 'pc', x: 0, y: 0 })) }), scene('b')],
    activeSceneId: 'a',
    entries: [entry('pc', 'character')],
  });
  const order = (s: TableState) => s.scenes[0].tokens?.map((t) => t.id);

  it('leva o token para a frente (fim da lista) ou para trás (início), dentro dos limites', () => {
    const s = three();
    expect(order(setTokenOrder(s, { placementId: 't1', index: 2 }))).toEqual(['t2', 't3', 't1']);
    expect(order(setTokenOrder(s, { placementId: 't3', index: 0 }))).toEqual(['t3', 't1', 't2']);
    expect(order(setTokenOrder(s, { placementId: 't1', index: 99 }))).toEqual(['t2', 't3', 't1']);
    const moved = setTokenOrder(s, { placementId: 't1', index: 2 });
    expect(moved.scenes[1]).toBe(s.scenes[1]);
  });

  it('ordem igual ou token inexistente devolve o mesmo estado', () => {
    const s = three();
    expect(setTokenOrder(s, { placementId: 't2', index: 1 })).toBe(s);
    expect(setTokenOrder(s, { placementId: 'x', index: 0 })).toBe(s);
  });

  it('trava e destrava (destravado = campo ausente); mesmo valor = mesmo estado', () => {
    const s = three();
    const locked = setTokenLock(s, { placementId: 't1', locked: true });
    expect(findPlacement(locked.scenes, 't1')?.locked).toBe(true);
    expect(isTokenLocked(findPlacement(locked.scenes, 't1')!)).toBe(true);
    expect(setTokenLock(locked, { placementId: 't1', locked: true })).toBe(locked);
    const free = setTokenLock(locked, { placementId: 't1', locked: false });
    expect('locked' in findPlacement(free.scenes, 't1')!).toBe(false);
  });

  it('token travado não se move; no grupo, só os destravados andam', () => {
    const s = setTokenLock(three(), { placementId: 't1', locked: true });
    expect(moveToken(s, { placementId: 't1', x: 50, y: 50 })).toBe(s);
    const group = moveTokens(s, { moves: [{ placementId: 't1', x: 9, y: 9 }, { placementId: 't2', x: 9, y: 9 }] });
    expect(findPlacement(group.scenes, 't1')).toMatchObject({ x: 0, y: 0 });
    expect(findPlacement(group.scenes, 't2')).toMatchObject({ x: 9, y: 9 });
  });

  it('transformação normaliza o giro e tira os campos neutros', () => {
    const s = three();
    const turned = setTokenTransform(s, { placementId: 't1', flipX: true, flipY: false, rotation: -90 });
    expect(findPlacement(turned.scenes, 't1')).toMatchObject({ flipX: true, rotation: 270 });
    expect('flipY' in findPlacement(turned.scenes, 't1')!).toBe(false);
    expect(transformOf(findPlacement(setTokenTransform(s, { placementId: 't1', flipX: false, flipY: true, rotation: 370.4 }).scenes, 't1')!)).toEqual({
      flipX: false,
      flipY: true,
      rotation: 10,
    });
    const reset = setTokenTransform(turned, { placementId: 't1', flipX: false, flipY: false, rotation: 0 });
    expect(findPlacement(reset.scenes, 't1')).toEqual({ id: 't1', entryId: 'pc', x: 0, y: 0 });
    expect(setTokenTransform(turned, { placementId: 't1', flipX: true, flipY: false, rotation: 270 })).toBe(turned);
  });
});

describe('atribuir a um jogador', () => {
  it('personagem: dono; NPC: quem controla; null tira; mesmo valor = mesmo estado', () => {
    const s = table();
    const pc = assignEntry(s, { entryId: 'pc', userId: 'u1' });
    expect(pc.entries.find((e) => e.id === 'pc')?.ownerUserId).toBe('u1');
    const npc = assignEntry(pc, { entryId: 'npc', userId: 'u2' });
    expect(npc.entries.find((e) => e.id === 'npc')?.controllerUserId).toBe('u2');
    const cleared = assignEntry(npc, { entryId: 'npc', userId: null });
    expect('controllerUserId' in cleared.entries.find((e) => e.id === 'npc')!).toBe(false);
    expect(assignEntry(cleared, { entryId: 'npc', userId: null })).toBe(cleared);
    expect(assignEntry(s, { entryId: 'act', userId: 'u1' })).toBe(s);
  });
});
