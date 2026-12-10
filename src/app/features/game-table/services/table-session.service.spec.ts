import { TestBed } from '@angular/core/testing';
import { DEFAULT_STATUS_MAX, TableState } from '../../../core/models/table-session.model';
import { WorldbuildService } from '../../worldbuild/services/worldbuild.service';
import { TableSessionService } from './table-session.service';

/** Deixa rodar os effects e as tarefas assíncronas. */
async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
  }
}

/**
 * Fachada da mesa: os métodos públicos passam pelos comandos puros de state/. Testa a ligação
 * serviço → comando → estado, com a mesa só na memória (`openInMemory`, sem sala).
 */
describe('TableSessionService (fachada)', () => {
  let session: TableSessionService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [TableSessionService] });
    session = TestBed.inject(TableSessionService);
    session.openInMemory();
  });

  it('cards da mesa: sem sala, só você, com o papel escolhido', () => {
    expect(session.people()).toHaveLength(1);
    expect(session.people()[0].role).toBe(session.role());
    session.setRole('player');
    expect(session.people()[0].role).toBe('player');
  });

  it('cria cena, coloca, move e remove um token', async () => {
    const scene = await session.addScene();
    expect(session.activeScene()?.id).toBe(scene.id);
    const pc = session.addEntry('character');
    const placement = session.placeToken(pc.id, { x: 10, y: 20 });
    expect(session.selectedTokenId()).toBe(placement?.id);

    session.moveToken(placement!.id, { x: 70, y: 70 });
    expect(session.resolvedTokenById(placement!.id)?.placement).toMatchObject({ x: 70, y: 70 });

    session.removeToken(placement!.id);
    expect(session.tokens()).toEqual([]);
    expect(session.selectedTokenId()).toBeNull();
  });

  it('itens no mapa: largar uma unidade do inventário e outro personagem pegar a pilha', async () => {
    await session.addScene();
    const a = session.addEntry('character');
    const b = session.addEntry('character');
    session.updateSheet(a.id, { inventory: [{ id: 'linha', itemId: 'espada', name: 'Espada velha', quantity: 2, equipped: true }] });

    const drop = await session.dropItem({ source: 'inventory', sheetId: a.id, inventoryId: 'linha' }, { x: 35, y: 35 });
    expect(drop?.item).toMatchObject({ itemId: 'espada', name: 'Espada velha' });
    expect(drop?.item.equipped).toBeUndefined();
    expect(session.inventoryOf(a.id)[0].quantity).toBe(1);
    expect(session.visibleDrops()).toHaveLength(1);

    session.setDropQuantity(drop!.id, 3);
    expect(session.pickUpDrop(drop!.id, b.id)).toBe('Espada velha');
    expect(session.inventoryOf(b.id)).toEqual([expect.objectContaining({ itemId: 'espada', name: 'Espada velha', quantity: 3 })]);
    expect(session.visibleDrops()).toEqual([]);
  });

  it('itens no mapa: só o mestre larga itens do mundo; o jogador não pega com NPC que não controla', async () => {
    await session.addScene();
    session.createTableItem('Tocha');
    const itemId = session.tableItems()[0].id;
    session.setRole('player');
    expect(await session.dropItem({ source: 'table', itemId }, { x: 0, y: 0 })).toBeNull();

    session.setRole('gm');
    const drop = (await session.dropItem({ source: 'table', itemId }, { x: 0, y: 0 }))!;
    const npc = session.addEntry('npc');
    const token = session.placeToken(npc.id, { x: 70, y: 0 })!;
    session.setRole('player');
    expect(session.pickupCandidates(drop).some((c) => c.sheetId === `npc:${token.id}`)).toBe(false);
    expect(session.pickUpDrop(drop.id, `npc:${token.id}`)).toBeNull();
  });

  it('Aspecto mágico: soma o nível, gasta o Custo salvo na ação e é recusada sem Espírito', async () => {
    const pc = session.addEntry('character');
    const theme = session.sheetOf(pc).themes[0];
    session.updateSheet(pc.id, { themes: [{ ...theme, tags: [{ id: 'fogo', text: 'Fogo', level: 5, magic: true }] }, ...session.sheetOf(pc).themes.slice(1)] });
    const action = session.addEntry('automation', { ownerEntryId: pc.id, roll: { dice: '2d12', modifier: 0, attributes: ['fogo'], spirit: 3 } });

    expect(session.formulaOf(action)).toBe('2d12+5');
    expect(session.manaCostOf(action)).toBe(3);
    const use = session.useAction(action, pc.id);
    expect('refused' in use).toBe(false);
    expect(session.manaOf(pc.id)).toBe(DEFAULT_STATUS_MAX - 3);

    // Espírito em 2: não rola nem gasta
    const bars = session.sheetData(pc.id)!.bars.map((b) => (b.id === 'status-spirit' ? { ...b, value: 2 } : b));
    session.updateStatus(pc.id, { bars });
    const refused = session.useAction(action, pc.id);
    expect('refused' in refused).toBe(true);
    expect(session.manaOf(pc.id)).toBe(2);
  });

  it('Ctrl+Z na ficha: a digitação volta inteira, por item; o que não é desta pessoa fica', () => {
    const pc = session.addEntry('character');
    const notes = () => session.sheetData(pc.id)!.sheet.notes;
    const page = notes()[0];
    const typed = (content: string) => notes().map((n) => (n.id === page.id ? { ...n, content } : n));
    session.updateSheet(pc.id, { notes: typed('a') });
    session.updateSheet(pc.id, { notes: typed('ab') });
    // Alteração que não entra no histórico desta pessoa (como a de outro jogador)
    session.withoutSheetHistory(() => session.updateSheet(pc.id, { eiros: 9, notes: [...notes(), { id: 'outra', title: 'Outra', content: 'x' }] }));
    expect(notes().map((n) => n.id)).toContain('outra');

    expect(session.undoSheet(pc.id)).toBe(true);
    expect(notes().find((n) => n.id === page.id)?.content).toBe(page.content);
    expect(notes().some((n) => n.id === 'outra')).toBe(true);
    expect(session.sheetData(pc.id)!.sheet.eiros).toBe(9);
    expect(session.undoSheet(pc.id)).toBe(false);

    expect(session.redoSheet(pc.id)).toBe(true);
    expect(notes().find((n) => n.id === page.id)?.content).toBe('ab');
  });

  it('Ctrl+Z na ficha: nome e barras voltam; o Espírito gasto numa rolagem não', () => {
    const pc = session.addEntry('character');
    const [theme, ...others] = session.sheetData(pc.id)!.sheet.themes;
    session.withoutSheetHistory(() =>
      session.updateSheet(pc.id, { themes: [{ ...theme, tags: [{ id: 'fogo', text: 'Fogo', level: 5, magic: true }] }, ...others] }),
    );
    session.renameSheet(pc.id, 'Ana');
    const action = session.addEntry('automation', { ownerEntryId: pc.id, roll: { dice: '2d12', modifier: 0, attributes: ['fogo'], spirit: 2 } });
    const body = () => session.sheetData(pc.id)!.bars.find((b) => b.id === 'status-body')!.value;
    session.updateStatus(pc.id, { bars: session.sheetData(pc.id)!.bars.map((b) => (b.id === 'status-body' ? { ...b, value: 5 } : b)) });
    session.useAction(action, pc.id);

    expect(session.undoSheet(pc.id)).toBe(true);
    expect(body()).toBe(DEFAULT_STATUS_MAX);
    expect(session.manaOf(pc.id)).toBe(DEFAULT_STATUS_MAX - 2);
    expect(session.undoSheet(pc.id)).toBe(true);
    expect(session.sheetData(pc.id)!.name).not.toBe('Ana');
  });

  it('paredes: o jogador não atravessa paredes nem portas fechadas; o mestre passa', async () => {
    await session.addScene();
    const pc = session.addEntry('character');
    const token = session.placeToken(pc.id, { x: 35, y: 35 })!;
    session.addWall({ kind: 'line', points: [{ x: 70, y: 0 }, { x: 70, y: 700 }] });

    session.setRole('player');
    session.moveToken(token.id, { x: 105, y: 35 });
    expect(session.placementById(token.id)).toMatchObject({ x: 35, y: 35 });
    session.moveTokens([{ placementId: token.id, x: 35, y: 105 }]);
    expect(session.placementById(token.id)).toMatchObject({ x: 35, y: 105 });

    session.setRole('gm');
    session.moveToken(token.id, { x: 105, y: 105 });
    expect(session.placementById(token.id)).toMatchObject({ x: 105, y: 105 });
  });

  it('regra de vínculo: alterar o token do personagem altera a ficha', async () => {
    await session.addScene();
    const pc = session.addEntry('character');
    const placement = session.placeToken(pc.id, { x: 0, y: 0 })!;
    session.updateToken(placement.id, { size: 3 });
    expect(session.entryById().get(pc.id)?.token?.size).toBe(3);
    expect(session.tokens()[0].size).toBeUndefined();
  });

  it('visão de NPC é de cada token: ligar num token não muda os outros nem o NPC', async () => {
    await session.addScene();
    const npc = session.addEntry('npc');
    const a = session.placeToken(npc.id, { x: 0, y: 0 })!;
    const b = session.placeToken(npc.id, { x: 70, y: 0 })!;
    session.updateToken(a.id, { vision: { enabled: true, range: 30 } });
    expect(session.resolvedTokenById(a.id)?.vision).toEqual({ enabled: true, range: 30 });
    expect(session.resolvedTokenById(b.id)?.vision.enabled).toBe(false);
    expect(session.tokenOf(session.entryById().get(npc.id)!).vision.enabled).toBe(false);

    // "Usar como padrão do NPC" leva a visão; os próximos tokens copiam
    session.saveTokenAsDefault(a.id);
    const c = session.placeToken(npc.id, { x: 140, y: 0 })!;
    expect(session.resolvedTokenById(c.id)?.vision).toEqual({ enabled: true, range: 30 });
    expect(session.resolvedTokenById(b.id)?.vision.enabled).toBe(false);
  });

  it('copiar e colar: cópia exata do token, inclusive em outra cena', async () => {
    const first = await session.addScene();
    const npc = session.addEntry('npc');
    const orig = session.placeToken(npc.id, { x: 0, y: 0 })!;
    session.updateToken(orig.id, { size: 2, vision: { enabled: true, range: 9 } });
    session.renameSheet(`npc:${orig.id}`, 'Chefe');
    expect(session.copyTokens([orig.id])).toBe(1);

    await session.addScene();
    const [pasted] = session.pasteTokens({ x: 140, y: 70 });
    expect(session.activeScene()?.tokens?.map((t) => t.id)).toEqual([pasted.id]);
    expect(session.selectedTokenId()).toBe(pasted.id);
    const token = session.resolvedTokenById(pasted.id)!;
    expect(token).toMatchObject({ name: 'Chefe', size: 2, vision: { enabled: true, range: 9 } });
    expect(token.placement).toMatchObject({ x: 140, y: 70 });

    // A cópia é independente do original
    session.updateToken(pasted.id, { size: 1 });
    session.setActiveScene(first.id);
    expect(session.resolvedTokenById(orig.id)?.size).toBe(2);
  });

  it('copiar e colar respeita as permissões e a ficha excluída', async () => {
    await session.addScene();
    const npc = session.addEntry('npc');
    const t = session.placeToken(npc.id, { x: 0, y: 0 })!;
    session.setRole('player');
    expect(session.copyTokens([t.id])).toBe(0);
    session.setRole('gm');
    expect(session.copyTokens([t.id])).toBe(1);
    session.removeEntry(npc.id);
    expect(session.pasteTokens({ x: 0, y: 0 })).toEqual([]);
  });

  it('copiar e colar item no chão: só o mestre; cópia em outra cena; vale o último copiado', async () => {
    await session.addScene();
    session.createTableItem('Tocha');
    const itemId = session.tableItems()[0].id;
    const orig = (await session.dropItem({ source: 'table', itemId }, { x: 0, y: 0 }))!;
    session.setDropQuantity(orig.id, 3);
    session.updateDrop(orig.id, { size: 2, color: '#ef4444' });

    session.setRole('player');
    expect(session.copyDrop(orig.id)).toBe(false);
    session.setRole('gm');
    expect(session.copyDrop(orig.id)).toBe(true);

    const other = await session.addScene();
    const pasted = (await session.pasteDrop({ x: 140, y: 70 }))!;
    expect(session.dropById(pasted.id)?.scene.id).toBe(other.id);
    expect(pasted).toMatchObject({ x: 140, y: 70, size: 2, color: '#ef4444', item: { itemId, table: true, quantity: 3 } });
    expect(pasted.item.id).not.toBe(orig.item.id);
    expect(session.selectedDropId()).toBe(pasted.id);

    // Copiar tokens depois: o Ctrl+V passa a colar os tokens, não o item
    const t = session.placeToken(session.addEntry('npc').id, { x: 0, y: 0 })!;
    session.copyTokens([t.id]);
    expect(session.copiedDrop()).toBeNull();
    expect(await session.pasteDrop({ x: 0, y: 0 })).toBeNull();
  });

  it('seleção: Shift+clique, caixa e remoção mantêm o grupo e o principal coerentes', async () => {
    await session.addScene();
    const npc = session.addEntry('npc');
    const [a, b, c] = [0, 70, 140].map((x) => session.placeToken(npc.id, { x, y: 0 })!);
    // placeToken seleciona só o último colocado
    expect([...session.selectedTokenIds()]).toEqual([c.id]);
    session.toggleTokenSelection(a.id);
    expect(session.selectedTokenId()).toBe(a.id);
    expect(session.movableSelection().map((t) => t.placement.id)).toEqual([a.id, c.id]);

    session.selectTokens([b.id], true);
    expect(session.selectedTokenIds().size).toBe(3);
    session.removeToken(a.id);
    expect(session.selectedTokenIds().has(a.id)).toBe(false);
    expect(session.selectedTokenId()).not.toBeNull();

    // O jogador não move NPC que não controla: fica fora do grupo móvel
    session.setRole('player');
    expect(session.movableSelection()).toEqual([]);
  });

  it('grupo: moveTokens move todos; copiar e colar mantém a formação', async () => {
    await session.addScene();
    const pc = session.addEntry('character');
    const a = session.placeToken(pc.id, { x: 0, y: 0 })!;
    const b = session.placeToken(pc.id, { x: 70, y: 140 })!;
    session.moveTokens([
      { placementId: a.id, x: 70, y: 70 },
      { placementId: b.id, x: 140, y: 210 },
    ]);
    expect(session.resolvedTokenById(b.id)?.placement).toMatchObject({ x: 140, y: 210 });

    expect(session.copyTokens([a.id, b.id])).toBe(2);
    const pasted = session.pasteTokens({ x: 700, y: 700 });
    expect(pasted.map((t) => [t.x, t.y])).toEqual([
      [700, 700],
      [770, 840],
    ]);
    expect(session.selectedTokenId()).toBe(pasted[0].id);
    expect(session.selectedTokenIds().size).toBe(2);
  });

  it('camadas: o novo entra na camada ativa, só ela responde, e trocar limpa a seleção', async () => {
    await session.addScene();
    const npc = session.addEntry('npc');
    const free = session.placeToken(npc.id, { x: 0, y: 0 })!;
    session.setActiveLayer('gm');
    expect(session.selectedTokenId()).toBeNull();
    const secret = session.placeToken(npc.id, { x: 70, y: 0 })!;
    expect(secret.layer).toBe('gm');
    session.addStroke({ points: [], color: '#fff', width: 4, opacity: 1 });
    // Só os objetos da camada de trabalho são interativos (seleção, borracha)
    expect(session.visibleTokens().map((t) => t.placement.id)).toEqual([secret.id]);
    expect(session.layerTokens().tokens.map((t) => t.placement.id)).toEqual([free.id]);
    expect(session.drawings().map((s) => s.layer)).toEqual(['gm']);

    // Mover para outra camada tira da seleção; Ctrl+Z volta
    session.selectToken(secret.id);
    session.setTokenLayer(secret.id, 'map');
    expect(session.layerTokens().map.map((t) => t.placement.id)).toEqual([secret.id]);
    expect(session.selectedTokenIds().has(secret.id)).toBe(false);
    expect(session.undo()).toBe(true);
    expect(session.layerTokens().gm.map((t) => t.placement.id)).toEqual([secret.id]);

    // O jogador trabalha sempre na camada Tokens e não vê a do Mestre
    session.setRole('player');
    expect(session.workLayer()).toBe('tokens');
    expect(session.layerTokens().gm).toEqual([]);
    expect(session.layerStrokes().gm).toEqual([]);
  });

  it('camadas: mover um token não recria as listas de desenhos e de itens (não redesenha essas camadas)', async () => {
    await session.addScene();
    session.setFog(true);
    session.createTableItem('Tocha');
    await session.dropItem({ source: 'table', itemId: session.tableItems()[0].id }, { x: 0, y: 0 });
    session.addStroke({ points: [], color: '#fff', width: 4, opacity: 1 });
    const token = session.placeToken(session.addEntry('character').id, { x: 35, y: 35 })!;
    const strokes = session.drawings();
    const mapStrokes = session.layerStrokes().map;
    const drops = session.visibleDrops();
    session.moveToken(token.id, { x: 105, y: 105 });
    expect(session.placementById(token.id)).toMatchObject({ x: 105, y: 105 });
    expect(session.drawings()).toBe(strokes);
    expect(session.layerStrokes().map).toBe(mapStrokes);
    expect(session.visibleDrops()).toBe(drops);
  });

  it('desenhos têm andar: o traço fica no andar em foco', async () => {
    await session.addScene();
    session.toggleIsometric();
    session.addLevel();
    session.viewLevel(1);
    session.addStroke({ points: [], color: '#fff', width: 4, opacity: 1 });
    expect(session.drawings().map((s) => s.level)).toEqual([1]);
    session.viewLevel(0);
    expect(session.drawings()).toEqual([]);
  });

  it('tokens de fichas novas entram no mapa com tamanho 3', async () => {
    await session.addScene();
    const pc = session.placeToken(session.addEntry('character').id, { x: 0, y: 0 })!;
    const npc = session.placeToken(session.addEntry('npc').id, { x: 0, y: 0 })!;
    expect(session.resolvedTokenById(pc.id)?.size).toBe(3);
    expect(session.resolvedTokenById(npc.id)?.size).toBe(3);
  });

  it('sem sala, os comandos valem na memória', async () => {
    await session.addScene();
    session.sendChat('olá');
    expect(session.scenes().length).toBe(1);
    expect(session.chat()[0].text).toBe('olá');
  });

  it('desenho: Ctrl+Z desfaz a borracha e depois o traço; Ctrl+Y refaz', async () => {
    await session.addScene();
    session.addStroke({ points: [], color: '#fff', width: 4, opacity: 1 });
    session.addStroke({ points: [], color: '#000', width: 4, opacity: 1 });
    session.eraseStrokes([session.drawings()[0].id]);
    expect(session.drawings().map((d) => d.color)).toEqual(['#000']);
    expect(session.undo()).toBe(true);
    expect(session.drawings().map((d) => d.color)).toEqual(['#fff', '#000']);
    expect(session.undo()).toBe(true);
    expect(session.drawings().map((d) => d.color)).toEqual(['#fff']);
    expect(session.redo()).toBe(true);
    expect(session.drawings().map((d) => d.color)).toEqual(['#fff', '#000']);
  });

  it('Ctrl+Z geral: mover e tirar tokens, portas e anotações; ação nova apaga o refazer', async () => {
    await session.addScene();
    const pc = session.addEntry('character');
    const token = session.placeToken(pc.id, { x: 100, y: 100 })!;
    session.moveToken(token.id, { x: 300, y: 300 });
    const note = session.addNote({ x: 5, y: 5 })!;
    session.removeTokens([token.id]);
    expect(session.scenes()[0].tokens).toEqual([]);

    expect(session.undo()).toBe(true); // volta o token
    expect(session.scenes()[0].tokens?.[0]).toMatchObject({ id: token.id });
    expect(session.undo()).toBe(true); // tira a anotação
    expect(session.scenes()[0].notes).toEqual([]);
    expect(session.redo()).toBe(true); // a anotação volta
    expect(session.scenes()[0].notes?.[0].id).toBe(note.id);
    session.addNote({ x: 9, y: 9 });
    expect(session.redo()).toBe(false);
    expect(session.undo()).toBe(true);
    expect(session.undo()).toBe(true);
    expect(session.undo()).toBe(true); // o token volta para onde foi colocado
    expect(session.scenes()[0].tokens?.[0]).toMatchObject({ x: 100, y: 100 });
    expect(session.undo()).toBe(true); // e sai do mapa
    expect(session.undo()).toBe(false);
  });

  it('estudos: falha crítica no 2d12 tira 1 SA; 3d6 não treina', () => {
    const pc = session.addEntry('character');
    const studies = [
      { id: 's1', text: 'Esgrima', sa: 2, sn: 4 },
      { id: 's2', text: '', sa: 0, sn: 0 },
      { id: 's3', text: '', sa: 0, sn: 0 },
    ];
    session.updateSheet(pc.id, { studies });
    const saOf = () => session.sheetData(pc.id)?.sheet.studies.find((s) => s.id === 's1')?.sa;

    // −30 garante total < 0 no 2d12 (falha crítica)
    // Mesa local: a rolagem é feita aqui (só a mesa online devolve null)
    const { roll } = session.quickRoll('2d12', -30, pc.id, 0, ['s1'])!;
    expect(roll.outcome).toBe('critical-failure');
    expect(saOf()).toBe(1);

    session.quickRoll('3d6', 30, pc.id, 0, ['s1']);
    expect(saOf()).toBe(1);
  });

  it('estudo ligado: usar o Aspecto treina sozinho, sobe o nível e avisa no chat', () => {
    const pc = session.addEntry('character');
    const themes = session.sheetData(pc.id)!.sheet.themes.map((t, i) => (i === 0 ? { ...t, tags: [{ id: 'lamina', text: 'Lâmina', level: 1 }] } : t));
    const studies = [
      { id: 's1', text: 'Lâmina', sa: 5, sn: 0, tagId: 'lamina' },
      { id: 's2', text: '', sa: 0, sn: 0 },
      { id: 's3', text: '', sa: 0, sn: 0 },
    ];
    session.updateSheet(pc.id, { themes, studies });
    expect(session.studyTagsOf(pc.id)).toEqual([]); // ligado: não aparece para marcar
    expect(session.trainedTagIdsOf(pc.id)).toEqual(new Set(['lamina']));

    // +30 garante o sucesso crítico (2 SA): 5 + 2 = 7 ≥ 6 → nível 2, sobra 1. O estudo não foi marcado: só o Aspecto
    const { levelUps } = session.quickRoll('2d12', 30, pc.id, 0, [], false, 0, { dice: '2d12', modifier: 0, attributes: ['lamina'] })!;
    const sheet = session.sheetData(pc.id)!.sheet;
    expect(sheet.themes[0].tags[0].level).toBe(2);
    expect(sheet.studies[0].sa).toBe(1);
    expect(levelUps).toEqual(['⭐ Lâmina subiu para o nível 2!']);
    expect(session.chat().at(-1)?.text).toBe('⭐ Lâmina subiu para o nível 2!');
  });

  it('automações de NPC do bestiário moram no NPC do mundo (e mudam de lugar ao trocar o dono)', async () => {
    const worldbuild = TestBed.inject(WorldbuildService);
    await settle();
    const npc = session.createWorldNpc();
    const abilitiesInWorld = () => worldbuild.byId().get(npc.worldNpcId!)?.abilities ?? [];

    const action = session.addEntry('automation', { ownerEntryId: npc.id });
    expect(abilitiesInWorld().map((a) => a.id)).toEqual([action.id]);
    expect(session.automationsOf(npc.id).map((a) => a.id)).toEqual([action.id]);

    session.updateEntry(action.id, { name: 'Mordida' });
    expect(abilitiesInWorld()[0]).toMatchObject({ name: 'Mordida', kind: 'automation' });
    expect(abilitiesInWorld()[0].ownerEntryId).toBeUndefined();

    // Vira ação geral do mestre: sai do mundo e fica na mesa, com o mesmo id
    session.updateEntry(action.id, { ownerEntryId: undefined });
    expect(abilitiesInWorld()).toEqual([]);
    expect(session.automationsOf(null).map((a) => [a.id, a.name])).toEqual([[action.id, 'Mordida']]);

    // E volta para o NPC
    session.updateEntry(action.id, { ownerEntryId: npc.id });
    expect(abilitiesInWorld().map((a) => a.id)).toEqual([action.id]);
    expect(session.automationsOf(null)).toEqual([]);

    session.removeEntry(action.id);
    expect(abilitiesInWorld()).toEqual([]);
  });

  it('ações antigas de NPC-referência (gravadas na mesa) passam para o NPC do mundo', async () => {
    const worldbuild = TestBed.inject(WorldbuildService);
    await settle();
    const base = worldbuild.create('npc');
    const old: TableState = {
      scenes: [],
      activeSceneId: null,
      entries: [
        { id: 'ref', kind: 'npc', name: 'Lobo', worldNpcId: base.id, createdAt: 0 },
        { id: 'uivo', kind: 'automation', name: 'Uivo', ownerEntryId: 'ref', createdAt: 0 },
        { id: 'geral', kind: 'automation', name: 'Trovão', createdAt: 0 },
      ],
    };
    session.openInMemory(old);
    await settle();
    expect(worldbuild.byId().get(base.id)?.abilities?.map((a) => a.id)).toEqual(['uivo']);
    expect(session.automationsOf('ref').map((a) => a.id)).toEqual(['uivo']);
    // Saiu da mesa e voltou uma vez só, vinda do NPC do mundo (no fim da lista)
    expect(session.entries().map((e) => e.id)).toEqual(['ref', 'geral', 'uivo']);
  });

  it('permissões seguem o papel: o jogador não edita NPC que não controla', () => {
    const npc = session.addEntry('npc');
    expect(session.canEdit(npc)).toBe(true);
    session.setRole('player');
    expect(session.canEdit(npc)).toBe(false);
    expect(session.canOpenSheet(npc.id)).toBe(false);
  });
});
