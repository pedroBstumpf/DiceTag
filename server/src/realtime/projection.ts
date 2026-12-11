import {
  canSeeLoreItem,
  controlsNpc,
  findPlacement,
  tokenSheetPlacement,
  doorSeen,
  isDocumentDrop,
  isDown,
  isGuildMember,
  isPointVisible,
  normalizeGuild,
  levelOf,
  ownQuickbars,
  ownsCharacter,
  visibleChat,
  visibleDoorsFor,
  visibleDropsFor,
  visibleNotesFor,
  visibleStrokesFor,
  visibleTokensFor,
  worldItemRefs,
  raceTraitsOf,
  type CharacterSheet,
  type DoorWall,
  type Presentation,
  type Scene,
  type TableEntry,
  type TableState,
  type TokenPlacement,
  type Viewer,
  type WorldItem,
} from '../domain';
import { canEditEntry } from './entry-access';
import type { SceneEvent } from './protocol';
import type { PlayerScene } from './vision';

/**
 * Projeção do estado por quem olha (SPEC.md §3.1, BACKEND_SECURITY.md §4.3): o servidor envia a
 * cada jogador só o que ele pode ver. Esconder na tela não basta — o jogador pode ler os dados
 * recebidos no navegador. As regras de visibilidade são as do front-end (`state/player-view.ts`).
 *
 * O jogador recebe só a cena aberta (sem as pastas de cenas) e, nela:
 * - tokens: os que algum token enxerga agora (personagens sempre); a ficha de token de NPC só se
 *   liberada (inteira ou só o inventário; inventário de token derrotado sempre);
 * - paredes: com névoa, NENHUMA (revelariam a planta do mapa), só as portas vistas ou exploradas,
 *   e os polígonos de visão vão à parte (`vision` na mensagem); sem névoa, as da camada dele;
 * - anotações públicas vistas ou exploradas; itens no chão e efeitos fixos visíveis, da camada dele.
 *
 * E, das fichas: personagens (sem as anotações pessoais dos outros), NPCs que controla, cujo
 * token está à vista, que estão na hierarquia de uma guilda dele ou numa Barra de Desafio da cena
 * dele (sem a ficha base), as guildas
 * de que é membro e só as ações dele. Sons: só os que estão tocando e os das áreas de som ambiente
 * da camada dele, sem o nome (o nome da faixa pode entregar o que vem por aí); o resto da aba Sons,
 * inclusive as pastas, é do mestre.
 */
export function projectState(state: TableState, viewer: Viewer, view: PlayerScene | null): TableState {
  // Mensagens privadas: só a quem enviou e a quem recebe (nem o mestre lê as dos outros)
  const chat = visibleChat(state.chat ?? [], viewer.userId);
  if (viewer.role === 'gm') return chat === (state.chat ?? []) ? state : { ...state, chat };
  const scene = view ? projectScene(view, viewer) : null;
  const onMap = new Set(scene?.tokens?.map((t) => t.entryId));
  // Sons das áreas de som ambiente da cena dele: vão como os que estão tocando (sem o nome)
  const zoneSounds = new Set(scene?.soundZones?.map((z) => z.entryId));
  // NPCs que vão com nome e imagem (sem a ficha): os citados na hierarquia das guildas da conta
  // (para o card) e os atribuídos às Barras de Desafio da cena dele (para o avatar da barra)
  const listedNpcs = new Set([
    ...state.entries
      .filter((e) => isGuildMember(e, viewer))
      .flatMap((g) => normalizeGuild(g.guild).hierarchy.flatMap((r) => r.members.flatMap((m) => (m.entryId ? [m.entryId] : [])))),
    ...(scene?.challenges ?? []).flatMap((bar) => bar.characterIds),
  ]);
  const projected: TableState = {
    ...state,
    sceneFolders: [],
    // A aba Sons é do mestre: as pastas dela não vão (os sons que vão saem sem `folderId`)
    soundFolders: [],
    scenes: scene ? [scene] : [],
    entries: state.entries.filter((e) => entryVisible(e, state, viewer, onMap, listedNpcs, zoneSounds)).map((e) => projectEntry(e, viewer)),
    chat,
  };
  // Quickbars: só as da conta, sem as fichas que ela não recebe
  return { ...projected, quickbars: ownQuickbars(state, viewer.userId, projected) };
}

/** Cena fictícia que leva à visão do streamer o token de NPC mostrado (fica fora do mapa: não é a cena aberta). */
export const SHOWCASE_SCENE_ID = '#vitrine';

/**
 * Modo Streamer: o mestre mandou mostrar a ficha `sheetId` na transmissão. A visão do streamer
 * (que olha como jogador) recebe essa ficha inteira, mesmo se secreta: foi o mestre quem escolheu.
 * - entrada (personagem, NPC, guilda): a entrada completa, no lugar da projetada, com as ações dela;
 * - token de NPC (`npc:<id>`): a entrada e o token com a ficha própria, numa cena fictícia que
 *   vem antes das outras (é nela que a tela procura o token) e nunca é a cena aberta.
 * Ficha que não existe: o estado volta igual.
 */
export function withShowcase(projected: TableState, full: TableState, sheetId: string | null): TableState {
  if (!sheetId) return projected;
  const placementId = tokenSheetPlacement(sheetId);
  const placement = placementId ? findPlacement(full.scenes, placementId) : undefined;
  if (placementId && !placement) return projected;
  const entry = full.entries.find((e) => e.id === (placement ? placement.entryId : sheetId));
  if (!entry || (entry.kind !== 'character' && entry.kind !== 'npc' && entry.kind !== 'guild')) return projected;
  // A ficha e as ações dela (a aba Habilidades também aparece na transmissão)
  const shown = full.entries.filter((e) => e.id === entry.id || e.ownerEntryId === entry.id);
  const shownIds = new Set(shown.map((e) => e.id));
  const entries = [...projected.entries.filter((e) => !shownIds.has(e.id)), ...shown];
  if (!placement) return { ...projected, entries };
  const source = full.scenes.find((s) => s.tokens?.some((t) => t.id === placement.id));
  const showcase: Scene = { id: SHOWCASE_SCENE_ID, name: '', gridSize: source?.gridSize ?? 70, showGrid: false, tokens: [placement] };
  return { ...projected, entries, scenes: [showcase, ...projected.scenes] };
}

/**
 * Mostrar aos jogadores: as fichas que o mestre está mostrando chegam ao jogador, em só leitura,
 * só com a parte mostrada (`part`; sem parte = a ficha inteira). Foi o mestre quem escolheu, então
 * vale mesmo para o que é secreto; o resto continua escondido.
 * - token de NPC (`npc:<id>`): o token com as liberações da parte ligadas (`sheetPublic`/
 *   `inventoryPublic`) e a ficha cortada como numa liberação comum (`projectPlacement`); fora da
 *   vista do jogador, numa cena fictícia que nunca é a aberta (como na transmissão), com a entrada;
 * - NPC do painel e guilda: a entrada com a ficha (só o inventário, se for essa a parte) e as ações
 *   dela; personagem: já chega ao jogador (só leitura), nada muda.
 */
export function withPresented(projected: TableState, full: TableState, items: readonly Presentation[], viewer: Viewer): TableState {
  let out = projected;
  for (const item of items) {
    if (!item.sheetId) continue;
    const placementId = tokenSheetPlacement(item.sheetId);
    out = placementId ? presentPlacement(out, full, placementId, item.part, viewer) : presentEntry(out, full, item.sheetId, item.part);
  }
  return out;
}

/** Token de NPC mostrado: liberações da parte ligadas, no lugar dele ou na cena fictícia. */
function presentPlacement(projected: TableState, full: TableState, placementId: string, part: Presentation['part'], viewer: Viewer): TableState {
  const placement = findPlacement(full.scenes, placementId);
  const entry = placement && full.entries.find((e) => e.id === placement.entryId);
  if (!placement || entry?.kind !== 'npc') return projected;
  // Token antigo sem ficha própria: usa a do NPC (é a que a janela mostra)
  const opened: TokenPlacement = {
    ...placement,
    ...(!placement.sheet && entry.sheet && { sheet: entry.sheet }),
    ...(part !== 'inventory' && { sheetPublic: true }),
    ...(part !== 'sheet' && { inventoryPublic: true }),
  };
  const shown = projectPlacement(opened, entry, viewer);
  const entries = projected.entries.some((e) => e.id === entry.id) ? projected.entries : [...projected.entries, projectEntry(entry, viewer)];
  if (projected.scenes.some((s) => s.tokens?.some((t) => t.id === placementId))) {
    const scenes = projected.scenes.map((s) => (s.tokens?.some((t) => t.id === placementId) ? { ...s, tokens: s.tokens.map((t) => (t.id === placementId ? shown : t)) } : s));
    return { ...projected, entries, scenes };
  }
  const source = full.scenes.find((s) => s.tokens?.some((t) => t.id === placementId));
  const existing = projected.scenes.find((s) => s.id === SHOWCASE_SCENE_ID);
  const showcase: Scene = existing
    ? { ...existing, tokens: [...(existing.tokens ?? []), shown] }
    : { id: SHOWCASE_SCENE_ID, name: '', gridSize: source?.gridSize ?? 70, showGrid: false, tokens: [shown] };
  return { ...projected, entries, scenes: [showcase, ...projected.scenes.filter((s) => s.id !== SHOWCASE_SCENE_ID)] };
}

/** NPC do painel ou guilda mostrados: a entrada com a ficha (ou só o inventário) e as ações dela. */
function presentEntry(projected: TableState, full: TableState, entryId: string, part: Presentation['part']): TableState {
  const entry = full.entries.find((e) => e.id === entryId);
  if (!entry || (entry.kind !== 'npc' && entry.kind !== 'guild')) return projected;
  const shown: TableEntry =
    part === 'inventory' && entry.kind === 'npc' && entry.sheet ? { ...entry, sheet: { inventory: entry.sheet.inventory } as CharacterSheet } : entry;
  const actions = part === 'inventory' ? [] : full.entries.filter((e) => e.ownerEntryId === entry.id);
  const ids = new Set([entry.id, ...actions.map((e) => e.id)]);
  return { ...projected, entries: [...projected.entries.filter((e) => !ids.has(e.id)), shown, ...actions] };
}

/** Polígonos de visão enviados ao jogador (null = sem névoa: ele vê o mapa todo). */
export function playerVision(viewer: Viewer, view: PlayerScene | null): PlayerScene['fog']['polygons'] | null {
  return viewer.role !== 'gm' && view?.fog.enabled ? view.fog.polygons : null;
}

/**
 * Evento efêmero (ping, efeito) que a conta pode receber: o jogador só os da cena aberta e, com
 * névoa, efeitos que começam ou terminam numa área visível da camada dele. Pings sempre: são um
 * aviso intencional de quem marcou.
 */
export function eventVisibleTo(event: SceneEvent, viewer: Viewer, view: PlayerScene | null): boolean {
  if (viewer.role === 'gm') return true;
  if (!view || event.sceneId !== view.scene.id) return false;
  if (event.kind === 'ping') return true;
  const { fx } = event;
  return levelOf(fx) === view.level && (isPointVisible(fx.from, view.fog) || isPointVisible(fx.to, view.fog));
}

// --- Cena ------------------------------------------------------------------------

function projectScene({ scene, level, tokens, fog }: PlayerScene, viewer: Viewer): Scene {
  const levelWalls = (scene.walls ?? []).filter((w) => levelOf(w) === level);
  const doors = levelWalls.filter((w): w is DoorWall => w.kind === 'door');
  return {
    ...scene,
    tokens: visibleTokensFor(tokens, 'player', fog, scene.gridSize).map((t) => projectPlacement(t.placement, t.entry, viewer)),
    walls: fog.enabled ? visibleDoorsFor(doors, 'player', fog, (d) => doorSeen(d.points, fog.polygons)) : levelWalls,
    notes: visibleNotesFor(scene.notes ?? [], 'player', fog),
    drops: visibleDropsFor((scene.drops ?? []).filter((d) => levelOf(d) === level), 'player', fog),
    // Desenhos: os do andar dele, sem os da camada do Mestre
    drawings: visibleStrokesFor(scene.drawings ?? [], 'player', level),
    effects: (scene.effects ?? []).filter((fx) => levelOf(fx) === level && (isPointVisible(fx.from, fog) || isPointVisible(fx.to, fog))),
    // Som ambiente: as áreas da camada dele (cada máquina calcula o volume pelos próprios tokens)
    soundZones: (scene.soundZones ?? []).filter((z) => levelOf(z) === level),
  };
}

/** Token de NPC: a ficha própria só se liberada (inteira ou só o inventário). */
function projectPlacement(placement: TokenPlacement, entry: TableEntry, viewer: Viewer): TokenPlacement {
  if (!placement.sheet || entry.kind !== 'npc' || controlsNpc(entry, viewer) || placement.sheetPublic) return placement;
  const { sheet, ...rest } = placement;
  const bars = placement.bars ?? entry.token?.bars ?? [];
  if (placement.inventoryPublic || isDown(bars)) return { ...rest, sheet: { inventory: sheet.inventory } as CharacterSheet };
  return rest;
}

// --- Fichas ------------------------------------------------------------------------

function entryVisible(
  entry: TableEntry,
  state: TableState,
  viewer: Viewer,
  onMap: ReadonlySet<string>,
  listedNpcs: ReadonlySet<string>,
  zoneSounds: ReadonlySet<string>,
): boolean {
  switch (entry.kind) {
    case 'character':
      return true;
    case 'npc':
      return controlsNpc(entry, viewer) || onMap.has(entry.id) || listedNpcs.has(entry.id);
    case 'guild':
      // Só os membros recebem a guilda (com as anotações: são de todos eles)
      return isGuildMember(entry, viewer);
    case 'automation':
      // Só as ações dele (personagem ou NPC que controla); as gerais e as de NPCs são do mestre
      return !!entry.ownerEntryId && canEditEntry(state, entry, viewer);
    case 'sound':
      // A aba Sons é do mestre; o jogador recebe só o que precisa para ouvir o que está tocando
      // e os sons das áreas de som ambiente da cena dele
      return zoneSounds.has(entry.id) || (state.playing ?? []).some((p) => p.entryId === entry.id);
    default:
      return false;
  }
}

function projectEntry(entry: TableEntry, viewer: Viewer): TableEntry {
  if (entry.kind === 'sound') {
    const { id, kind, createdAt, blobId, volume, loop } = entry;
    return { id, kind, createdAt, name: '', blobId, volume, loop };
  }
  if (entry.kind === 'npc' && !controlsNpc(entry, viewer)) {
    const { sheet: _sheet, ...rest } = entry;
    return rest;
  }
  if (entry.kind === 'character' && entry.sheet && !ownsCharacter(entry, viewer)) {
    return { ...entry, sheet: { ...entry.sheet, notes: [] } };
  }
  return entry;
}

// --- Lore ----------------------------------------------------------------------------

/**
 * Itens do mundo da mesa que a conta pode ver (aba Lore):
 * - mestre: todos;
 * - jogador: os que estão em pastas reveladas nesta mesa (`canSeeLoreItem`) + o mínimo do que a
 *   mesa mostra a ele, sempre fora da árvore (`parentId: null`, a aba Lore não os lista):
 *   - NPCs do bestiário que ele vê (nome e token, para desenhar os tokens), sem a ficha base;
 *   - Raças (ele escolhe a do personagem na ficha): nome, características e modificadores;
 *   - cartão dos itens citados nos inventários e no chão que ele vê;
 *   - documentos largados no chão que ele vê (nome e texto, com as imagens).
 *
 * `state` é o estado JÁ PROJETADO para a conta: só os NPCs que ela vê ou controla entram.
 */
export function projectLore(items: readonly WorldItem[], state: TableState, viewer: Viewer): WorldItem[] {
  if (viewer.role === 'gm') return [...items];
  const revealed = new Set(state.lore?.revealed ?? []);
  const byId = new Map(items.map((i) => [i.id, i]));
  const parentOf = (id: string) => byId.get(id)?.parentId;
  const visible = items.filter((i) => canSeeLoreItem(revealed, parentOf, i.id, false, viewer));
  const seen = new Set(visible.map((i) => i.id));
  for (const entry of state.entries) {
    const npc = entry.worldNpcId ? byId.get(entry.worldNpcId) : undefined;
    if (!npc || seen.has(npc.id)) continue;
    seen.add(npc.id);
    // Quem controla o NPC edita a ficha base dele: recebe o item inteiro
    if (controlsNpc(entry, viewer)) visible.push({ ...npc, parentId: null });
    else visible.push({ id: npc.id, type: 'npc', name: npc.name, parentId: null, createdAt: npc.createdAt, updatedAt: npc.updatedAt, token: npc.token });
  }
  const summary = (i: WorldItem) => ({ id: i.id, type: i.type, name: i.name, parentId: null, createdAt: i.createdAt, updatedAt: i.updatedAt });
  for (const race of items) {
    if (race.type !== 'race' || seen.has(race.id)) continue;
    seen.add(race.id);
    visible.push({ ...summary(race), traits: raceTraitsOf(race), statusMods: race.statusMods });
  }
  // Documentos no chão que a conta vê (o estado projetado só traz esses): o texto inteiro, para ler e
  // pegar, e a imagem do documento (o token no mapa)
  for (const drop of state.scenes.flatMap((s) => s.drops ?? [])) {
    const doc = isDocumentDrop(drop) ? byId.get(drop.item.itemId) : undefined;
    if (doc?.type !== 'document' || seen.has(doc.id)) continue;
    seen.add(doc.id);
    visible.push({ ...summary(doc), content: doc.content, blobId: doc.blobId });
  }
  // Itens: os do estado projetado e os do inventário dos NPCs do bestiário que a conta controla
  const controlled = state.entries.filter((e) => controlsNpc(e, viewer)).flatMap((e) => byId.get(e.worldNpcId ?? '')?.sheet?.inventory ?? []);
  for (const id of [...worldItemRefs(state), ...controlled.filter((i) => !i.table).map((i) => i.itemId)]) {
    const item = byId.get(id);
    if (item?.type !== 'item' || seen.has(id)) continue;
    seen.add(id);
    visible.push({ ...summary(item), tags: item.tags, description: item.description, blobId: item.blobId });
  }
  return visible;
}
