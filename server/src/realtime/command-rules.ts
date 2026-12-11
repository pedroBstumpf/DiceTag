import {
  addedRefs,
  canEditTableItem,
  canHoldDocument,
  canPinToQuickbar,
  canSeeLoreItem,
  canRemoveFixedFx,
  clampLevelIn,
  defaultToken,
  findDrop,
  findPlacement,
  hasSheet,
  inventoryHolder,
  isDocumentDrop,
  isDown,
  isTokenLocked,
  normalizeGuild,
  layerOf,
  levelOf,
  MAX_NOTE_PAGES,
  MAX_SCENE_TAGS,
  MAX_SKILLS,
  movePathBlocked,
  normalizeSheet,
  quantityOf,
  sheetAccess,
  tokenSheetPlacement,
  visibleDropsFor,
  visibleTokensFor,
  wallsBlockMovement,
  wallsToSegments,
  type Quickbar,
  type Scene,
  type TableCommandType,
  type TableEntry,
  type TableState,
  type Viewer,
} from '../domain';
import type { ValidPayload } from './command-schemas';
import { canEditEntry } from './entry-access';
import type { PresencePerson } from './presence';
import { projectState } from './projection';
import { withGuildLists, withSheetLists } from './sheet-lists';
import { playerGuildPatch, playerSheetChange, playerSheetPatch } from './sheet-rules';

// Quem edita cada ficha mora em `entry-access.ts` (a projeção também usa); reexportado para os testes
export { canEditEntry };
import type { PlayerScene } from './vision';
import type { WorldView } from './world';

/**
 * Autorização de cada comando da mesa no servidor (SPEC.md §3.3): o navegador não é confiável,
 * então TODO comando passa por aqui antes de ser aplicado, com as mesmas regras puras do
 * front-end (`state/permissions.ts`) e algumas a mais, que só fazem sentido com várias contas.
 *
 * Cada regra recebe o payload já validado (formato) e devolve:
 * - `ok` com o payload final — às vezes "carimbado" pelo servidor (autor da mensagem, dono do
 *   efeito, horário): campos que o cliente não pode escolher;
 * - ou o motivo da recusa (mensagem curta e segura para mostrar ao usuário).
 */

// --- Tipos ---------------------------------------------------------------------

export interface RuleContext {
  state: TableState;
  /** Quem envia (o papel vem da conta: dono da mesa = mestre). */
  viewer: Viewer & { userId: string };
  userName: string;
  now: number;
  /** A mesa passou do tamanho máximo: comandos que acrescentam dados são recusados. */
  full: boolean;
  /** Mundo da mesa: Raças aplicadas na ficha e itens que entram no inventário. */
  world: WorldView;
  /** Cena aberta como os jogadores a veem (calculada só se a regra precisar). */
  playerScene: () => PlayerScene | null;
  /** Quem está na sala agora (destino das mensagens privadas). Sem ela, privada é recusada. */
  people?: () => PresencePerson[];
}

export type RuleResult<P> = { ok: true; payload: P } | { ok: false; reason: string };
type Rule<K extends TableCommandType> = (payload: ValidPayload<K>, ctx: RuleContext) => RuleResult<ValidPayload<K>>;

// --- Limites de quantidade por mesa/cena ---------------------------------------

export const LIMITS = {
  scenes: 100,
  sceneFolders: 100,
  soundFolders: 200,
  entries: 2000,
  tokensPerScene: 500,
  dropsPerScene: 500,
  wallsPerScene: 5000,
  soundZonesPerScene: 200,
  strokesPerScene: 3000,
  notesPerScene: 500,
  fxPerScene: 100,
  challengesPerScene: 20,
  tableItems: 2000,
} as const;

// --- Auxiliares ----------------------------------------------------------------

const allow = <P>(payload: P): RuleResult<P> => ({ ok: true, payload });
const deny = <P>(reason: string): RuleResult<P> => ({ ok: false, reason });
const NOT_ALLOWED = 'Você não tem permissão para isso.';
const ONLY_GM = 'Só o mestre pode fazer isso.';
const FULL = 'A mesa atingiu o tamanho máximo.';
const NO_EIROS = 'Eiros insuficientes.';

const isGm = (ctx: RuleContext) => ctx.viewer.role === 'gm';
const gmOnly = <K extends TableCommandType>(): Rule<K> => (payload, ctx) => (isGm(ctx) ? allow(payload) : deny(ONLY_GM));
const LOCKED = 'Token travado: destrave antes de mover.';
const sceneOf = (state: TableState, sceneId: string): Scene | undefined => state.scenes.find((s) => s.id === sceneId);
const entryOf = (state: TableState, entryId: string | undefined): TableEntry | undefined =>
  entryId ? state.entries.find((e) => e.id === entryId) : undefined;

/** O jogador só mexe na cena aberta (é a única que ele recebe). */
const inActiveScene = (ctx: RuleContext, sceneId: string) => isGm(ctx) || ctx.state.activeSceneId === sceneId;

/**
 * Token que a conta pode mover/alterar (pela ficha de origem). O jogador só alcança a camada
 * Tokens: na camada Mapa o token é cenário fixo (mesmo o personagem dele) e a do Mestre é secreta.
 */
function canEditPlacement(state: TableState, placementId: string, viewer: Viewer): boolean {
  const placement = findPlacement(state.scenes, placementId);
  if (!placement || (viewer.role !== 'gm' && layerOf(placement) !== 'tokens')) return false;
  return canEditEntry(state, entryOf(state, placement.entryId), viewer);
}

/** Traços da cena que estão fora da camada Tokens (o jogador não apaga nem recoloca esses). */
function strokesOutsideTokens(state: TableState, sceneId: string, ids: readonly string[]): boolean {
  const wanted = new Set(ids);
  return (sceneOf(state, sceneId)?.drawings ?? []).some((s) => wanted.has(s.id) && layerOf(s) !== 'tokens');
}

/** O token existe e está travado (ninguém o move, nem o mestre: destrava antes). */
function lockedToken(state: TableState, placementId: string): boolean {
  const placement = findPlacement(state.scenes, placementId);
  return !!placement && isTokenLocked(placement);
}

/** Regra de quem edita o token: o mestre ou quem pode editar a ficha de origem. */
const placementEditor =
  <K extends 'setTokenOrder' | 'setTokenLock' | 'setTokenTransform'>(): Rule<K> =>
  (p, ctx) =>
    isGm(ctx) || canEditPlacement(ctx.state, p.placementId, ctx.viewer) ? allow(p) : deny(NOT_ALLOWED);

/** Cena onde está o token. */
function sceneOfPlacement(state: TableState, placementId: string): Scene | undefined {
  return state.scenes.find((s) => s.tokens?.some((t) => t.id === placementId));
}

/**
 * Jogador movendo um token até (x, y): só na cena aberta (a única que ele vê) e sem atravessar
 * parede nem porta fechada da camada do token (`wallsBlockMovement` + `movePathBlocked`, as
 * mesmas regras do front). Devolve o motivo da recusa, ou null.
 */
function playerMoveProblem(ctx: RuleContext, placementId: string, x: number, y: number): string | null {
  const scene = sceneOfPlacement(ctx.state, placementId);
  const placement = scene?.tokens?.find((t) => t.id === placementId);
  if (!scene || !placement || !inActiveScene(ctx, scene.id)) return NOT_ALLOWED;
  if (!wallsBlockMovement(ctx.viewer)) return null;
  const walls = (scene.walls ?? []).filter((w) => levelOf(w) === levelOf(placement));
  return movePathBlocked(placement, { x, y }, wallsToSegments(walls)) ? 'Uma parede bloqueia o caminho.' : null;
}

/** O jogador enxerga este token agora? (cena aberta, camada dele, fora da névoa) */
function tokenInView(ctx: RuleContext, placementId: string): boolean {
  const view = ctx.playerScene();
  return !!view && visibleTokensFor(view.tokens, 'player', view.fog, view.scene.gridSize).some((t) => t.placement.id === placementId);
}

/** O jogador enxerga este item no chão agora? */
function dropInView(ctx: RuleContext, dropId: string): boolean {
  const view = ctx.playerScene();
  if (!view) return false;
  const here = (view.scene.drops ?? []).filter((d) => levelOf(d) === view.level);
  return visibleDropsFor(here, 'player', view.fog).some((d) => d.id === dropId);
}

// --- Regras --------------------------------------------------------------------

export const COMMAND_RULES: { [K in TableCommandType]: Rule<K> } = {
  // Cenas, pastas e camadas: preparação do mestre
  addScene: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    if (ctx.full || ctx.state.scenes.length >= LIMITS.scenes) return deny(FULL);
    if (sceneOf(ctx.state, p.scene.id)) return deny('Cena já existe.');
    return allow(p);
  },
  updateScene: gmOnly(),
  setActiveScene: gmOnly(),
  removeScene: gmOnly(),
  addSceneFolder: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    const folders = ctx.state.sceneFolders ?? [];
    if (ctx.full || folders.length >= LIMITS.sceneFolders) return deny(FULL);
    return folders.some((f) => f.id === p.folder.id) ? deny('Pasta já existe.') : allow(p);
  },
  renameSceneFolder: gmOnly(),
  removeSceneFolder: gmOnly(),
  moveSceneToFolder: gmOnly(),
  addLevel: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    return sceneOf(ctx.state, p.sceneId)?.levels?.some((l) => l.id === p.level.id) ? deny('Camada já existe.') : allow(p);
  },
  renameLevel: gmOnly(),
  setLevelImage: gmOnly(),
  removeLevel: gmOnly(),
  setPlayerLevel: gmOnly(),

  // Fichas, NPCs, sons e ações
  addEntry: (p, ctx) => {
    if (ctx.full || ctx.state.entries.length >= LIMITS.entries) return deny(FULL);
    if (entryOf(ctx.state, p.entry.id)) return deny('Arquivo já existe.');
    if (isGm(ctx)) return allow(p);
    const { entry } = p;
    if (entry.kind === 'character') {
      // Personagem criado por jogador é sempre dele; não escolhe controlador nem vínculo ao bestiário
      const { controllerUserId: _c, worldNpcId: _w, ...rest } = entry;
      // Ficha e barras novas valem como as de um personagem em branco (raça, máximos…)
      const base = defaultToken('character');
      const change = playerSheetChange(ctx, { sheet: normalizeSheet(undefined), bars: base.bars }, { sheet: rest.sheet, bars: rest.token?.bars });
      if (!change.ok) return change;
      const { sheet, bars } = change.payload;
      return allow({
        entry: { ...rest, ownerUserId: ctx.viewer.userId, ...(sheet && { sheet }), ...(bars && { token: { ...(rest.token ?? base), bars } }) },
      });
    }
    if (entry.kind === 'automation' && canEditEntry(ctx.state, entryOf(ctx.state, entry.ownerEntryId), ctx.viewer)) return allow(p);
    return deny(NOT_ALLOWED);
  },
  assignEntry: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    const entry = entryOf(ctx.state, p.entryId);
    return entry?.kind === 'character' || entry?.kind === 'npc' ? allow(p) : deny('Ficha não encontrada.');
  },
  updateEntry: (p, ctx) => {
    const current = entryOf(ctx.state, p.entryId);
    if (!current) return deny('Arquivo não encontrado.');
    if (isGm(ctx)) return allow(p);
    if (!canEditEntry(ctx.state, current, ctx.viewer)) return deny(NOT_ALLOWED);
    const { patch } = p;
    if (patch.controllerUserId !== undefined || patch.worldNpcId !== undefined || patch.role !== undefined) return deny(ONLY_GM);
    // Pastas da aba Sons: organização do mestre
    if (patch.folderId !== undefined) return deny(ONLY_GM);
    // Guilda: membros mudam só por `patchGuild` (com as regras dela) e quem faz parte é do mestre
    if (patch.memberUserIds !== undefined) return deny(ONLY_GM);
    if (patch.guild !== undefined) return deny(NOT_ALLOWED);
    // "Vincular à minha conta": só para a própria conta
    if (patch.ownerUserId !== undefined && patch.ownerUserId !== ctx.viewer.userId) return deny(NOT_ALLOWED);
    if (patch.ownerEntryId !== undefined && !canEditEntry(ctx.state, entryOf(ctx.state, patch.ownerEntryId), ctx.viewer)) return deny(NOT_ALLOWED);
    if (!patch.sheet && !patch.token) return allow(p);
    // Ficha e barras: regras do servidor (raça, SN, máximo das barras de status, itens)
    const token = ctx.world.tokenOf(current);
    const change = playerSheetChange(ctx, { sheet: normalizeSheet(current.sheet), bars: token.bars }, { sheet: patch.sheet, bars: patch.token?.bars });
    if (!change.ok) return change;
    const { sheet, bars } = change.payload;
    return allow({ ...p, patch: { ...patch, ...(sheet && { sheet }), ...(bars && { token: { ...(patch.token ?? token), bars } }) } });
  },
  // Ficha por campo. Listas por item (`lists`) primeiro viram os valores finais, juntadas à ficha
  // gravada e conferidas pelo esquema (`withSheetLists`); daí em diante, como um patch comum
  patchSheet: (p, ctx) => {
    const placementId = tokenSheetPlacement(p.sheetId);
    if (placementId) {
      const placement = findPlacement(ctx.state.scenes, placementId);
      const entry = placement && entryOf(ctx.state, placement.entryId);
      if (!placement || entry?.kind !== 'npc') return deny('Ficha não encontrada.');
      if (!isGm(ctx) && !canEditPlacement(ctx.state, placementId, ctx.viewer)) return deny(NOT_ALLOWED);
      const before = { sheet: normalizeSheet(placement.sheet ?? entry.sheet), bars: placement.bars ?? ctx.world.tokenOf(entry).bars };
      const merged = withSheetLists(before.sheet, p);
      if (!merged.ok || isGm(ctx)) return merged;
      // Cópia da ficha no token (NPC que o jogador controla): mesmas regras da ficha
      return playerSheetPatch(ctx, before, merged.payload);
    }
    const entry = entryOf(ctx.state, p.sheetId);
    if (!entry || !hasSheet(entry.kind)) return deny('Ficha não encontrada.');
    if (!isGm(ctx) && !canEditEntry(ctx.state, entry, ctx.viewer)) return deny(NOT_ALLOWED);
    const sheet = normalizeSheet(entry.sheet);
    const merged = withSheetLists(sheet, p);
    if (!merged.ok || isGm(ctx)) return merged;
    // Junta à ficha gravada e confere como a ficha inteira (raça, SN, máximo das barras, itens)
    return playerSheetPatch(ctx, { sheet, bars: ctx.world.tokenOf(entry).bars }, merged.payload);
  },
  // Guilda por campo: mestre livre; membro com as regras da guilda (máximo das barras, SN, itens, hierarquia)
  patchGuild: (p, ctx) => {
    const entry = entryOf(ctx.state, p.entryId);
    if (entry?.kind !== 'guild') return deny('Guilda não encontrada.');
    if (!isGm(ctx) && !canEditEntry(ctx.state, entry, ctx.viewer)) return deny(NOT_ALLOWED);
    const guild = normalizeGuild(entry.guild);
    const merged = withGuildLists(guild, p);
    if (!merged.ok || isGm(ctx)) return merged;
    return playerGuildPatch(ctx, guild, merged.payload);
  },
  setGuildMembers: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    return entryOf(ctx.state, p.entryId)?.kind === 'guild' ? allow(p) : deny('Guilda não encontrada.');
  },
  removeEntry: (p, ctx) => {
    if (isGm(ctx)) return allow(p);
    const entry = entryOf(ctx.state, p.entryId);
    const own = entry?.kind === 'character' ? entry.ownerUserId === ctx.viewer.userId : entry?.kind === 'automation';
    return own && canEditEntry(ctx.state, entry, ctx.viewer) ? allow(p) : deny(NOT_ALLOWED);
  },
  setSoundMaster: gmOnly(),
  // Quem chega depois entra no ponto certo da faixa: o horário vem do servidor, não do cliente.
  // Avançar/voltar (offset) = a faixa "começou" offset ms antes de agora.
  setSoundPlaying: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    if (entryOf(ctx.state, p.entryId)?.kind !== 'sound') return deny('Som não encontrado.');
    return allow({ ...p, startedAt: Math.max(0, ctx.now - (p.playing ? (p.offset ?? 0) : 0)) });
  },
  stopAllSounds: gmOnly(),
  // Pastas da aba Sons: organização do mestre
  addSoundFolder: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    const folders = ctx.state.soundFolders ?? [];
    if (ctx.full || folders.length >= LIMITS.soundFolders) return deny(FULL);
    return folders.some((f) => f.id === p.folder.id) ? deny('Pasta já existe.') : allow(p);
  },
  renameSoundFolder: gmOnly(),
  moveSoundFolder: gmOnly(),
  removeSoundFolder: gmOnly(),
  moveSoundToFolder: gmOnly(),

  // Tokens
  placeToken: (p, ctx) => {
    const scene = sceneOf(ctx.state, p.sceneId);
    if (!scene) return deny('Cena não encontrada.');
    if (ctx.full || (scene.tokens?.length ?? 0) >= LIMITS.tokensPerScene) return deny(FULL);
    if (findPlacement(ctx.state.scenes, p.placement.id)) return deny('Token já existe.');
    const entry = entryOf(ctx.state, p.placement.entryId);
    if (entry?.kind !== 'character' && entry?.kind !== 'npc') return deny('Ficha não encontrada.');
    if (isGm(ctx)) return allow(p);
    if (!inActiveScene(ctx, p.sceneId) || !canEditEntry(ctx.state, entry, ctx.viewer)) return deny(NOT_ALLOWED);
    // Só na camada dos jogadores, e um token por ficha na cena: um segundo token (arrastado ou
    // colado do outro lado de uma parede) seria um jeito de atravessá-la
    if (levelOf(p.placement) !== clampLevelIn(scene, scene.playerLevel ?? 0)) return deny(NOT_ALLOWED);
    if ((scene.tokens ?? []).some((t) => t.entryId === entry.id)) return deny('Esta ficha já tem um token nesta cena.');
    // Token novo do jogador: só a posição; tamanho, barras, ficha e liberações vêm da ficha de
    // origem (`resolveToken` usa a da ficha enquanto o token não tem os próprios valores)
    const { id, entryId, x, y, level } = p.placement;
    return allow({ ...p, placement: { id, entryId, x, y, ...(level !== undefined && { level }) } });
  },
  updatePlacement: (p, ctx) => {
    if ((p.patch.x !== undefined || p.patch.y !== undefined) && lockedToken(ctx.state, p.placementId)) return deny(LOCKED);
    if (isGm(ctx)) return allow(p);
    if (!canEditPlacement(ctx.state, p.placementId, ctx.viewer)) return deny(NOT_ALLOWED);
    if (p.patch.sheetPublic !== undefined || p.patch.inventoryPublic !== undefined || p.patch.layer !== undefined) return deny(ONLY_GM);
    const placement = findPlacement(ctx.state.scenes, p.placementId)!;
    // Trocar de camada é do mestre (PageUp/PageDown); posição, mesmo só x ou só y, passa pelas paredes
    if (p.patch.level !== undefined && p.patch.level !== levelOf(placement)) return deny(ONLY_GM);
    if (p.patch.x !== undefined || p.patch.y !== undefined) {
      const problem = playerMoveProblem(ctx, p.placementId, p.patch.x ?? placement.x, p.patch.y ?? placement.y);
      if (problem) return deny(problem);
    }
    if (!p.patch.sheet && !p.patch.bars) return allow(p);
    // Cópia da ficha no token (NPC que o jogador controla): mesmas regras da ficha
    const entry = entryOf(ctx.state, placement.entryId)!;
    const before = { sheet: normalizeSheet(placement.sheet ?? entry.sheet), bars: placement.bars ?? ctx.world.tokenOf(entry).bars };
    const change = playerSheetChange(ctx, before, { sheet: p.patch.sheet, bars: p.patch.bars });
    if (!change.ok) return change;
    return allow({ ...p, patch: { ...p.patch, ...change.payload } });
  },
  moveToken: (p, ctx) => {
    if (lockedToken(ctx.state, p.placementId)) return deny(LOCKED);
    if (isGm(ctx)) return allow(p);
    if (!canEditPlacement(ctx.state, p.placementId, ctx.viewer)) return deny(NOT_ALLOWED);
    const problem = playerMoveProblem(ctx, p.placementId, p.x, p.y);
    return problem ? deny(problem) : allow(p);
  },
  moveTokens: (p, ctx) => {
    if (p.moves.some((m) => lockedToken(ctx.state, m.placementId))) return deny(LOCKED);
    if (isGm(ctx)) return allow(p);
    for (const m of p.moves) {
      if (!canEditPlacement(ctx.state, m.placementId, ctx.viewer)) return deny(NOT_ALLOWED);
      const problem = playerMoveProblem(ctx, m.placementId, m.x, m.y);
      if (problem) return deny(problem);
    }
    return allow(p);
  },
  removeToken: (p, ctx) => (isGm(ctx) || canEditPlacement(ctx.state, p.placementId, ctx.viewer) ? allow(p) : deny(NOT_ALLOWED)),
  setTokenPublic: gmOnly(),
  // Ordem de desenho, trava e giro: quem edita o token (a trava não é só do mestre: o jogador destrava o dele)
  setTokenOrder: placementEditor(),
  setTokenLock: placementEditor(),
  setTokenTransform: placementEditor(),
  // Camada (Mapa, Tokens, Mestre): preparação do mestre
  setTokenLayer: gmOnly(),

  // Itens no mapa: do mestre (largar/pegar pelo jogador vira um comando atômico do servidor — SPEC §1)
  addDrop: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    const scene = sceneOf(ctx.state, p.sceneId);
    if (ctx.full || (scene?.drops?.length ?? 0) >= LIMITS.dropsPerScene) return deny(FULL);
    return findDrop(ctx.state.scenes, p.drop.id) ? deny('Item já existe.') : allow(p);
  },
  moveDrop: gmOnly(),
  setDropQuantity: gmOnly(),
  updateDrop: gmOnly(),
  setDropOrder: gmOnly(),
  removeDrop: gmOnly(),
  setDropLayer: gmOnly(),

  // Itens que mudam de lugar: um comando só, com preço e estoque conferidos AQUI (o cliente não escolhe o valor)
  transferItem: (p, ctx) => {
    const from = inventoryHolder(ctx.state, p.fromId);
    const to = inventoryHolder(ctx.state, p.toId);
    if (!from || !to || p.fromId === p.toId) return deny('Ficha não encontrada.');
    const item = from.sheet.inventory.find((i) => i.id === p.inventoryId);
    if (!item || quantityOf(item) < 1) return deny('Este item acabou.');
    if (to.sheet.inventory.some((i) => i.id === p.newEntryId)) return deny('Item já existe.');
    if (isGm(ctx)) return (p.cost ?? 0) > to.sheet.eiros ? deny(NO_EIROS) : allow(p);
    const { cost: _cost, ...free } = p;
    // "Dar para": a origem é da conta; quem recebe é um personagem da mesa; nunca cobra nada
    if (canEditEntry(ctx.state, from.entry, ctx.viewer)) {
      return to.entry.kind === 'character' || canEditEntry(ctx.state, to.entry, ctx.viewer) ? allow(free) : deny(NOT_ALLOWED);
    }
    // Comprar ou lootear: de um token de NPC à vista, com o inventário liberado, para uma ficha da conta
    if (!from.placement || !canEditEntry(ctx.state, to.entry, ctx.viewer) || !tokenInView(ctx, from.placement.id)) return deny(NOT_ALLOWED);
    const bars = from.placement.bars ?? ctx.world.tokenOf(from.entry).bars;
    if (!sheetAccess(ctx.viewer, { entry: from.entry, bars }, from.placement).inventory) return deny(NOT_ALLOWED);
    if (isDown(bars)) return allow(free);
    if (item.price === undefined) return deny('Este item não está à venda.');
    return to.sheet.eiros < item.price ? deny(NO_EIROS) : allow({ ...free, cost: item.price });
  },
  dropFromInventory: (p, ctx) => {
    const scene = sceneOf(ctx.state, p.sceneId);
    const holder = inventoryHolder(ctx.state, p.sheetId);
    if (!scene || !holder) return deny('Ficha não encontrada.');
    if (!inActiveScene(ctx, p.sceneId) || !canEditEntry(ctx.state, holder.entry, ctx.viewer)) return deny(NOT_ALLOWED);
    const item = holder.sheet.inventory.find((i) => i.id === p.inventoryId);
    if (!item || quantityOf(item) < 1) return deny('Este item acabou.');
    if (ctx.full || (scene.drops?.length ?? 0) >= LIMITS.dropsPerScene) return deny(FULL);
    if (findDrop(ctx.state.scenes, p.dropId)) return deny('Item já existe.');
    if (isGm(ctx)) return allow(p);
    // O jogador só larga no andar dele e na camada Tokens
    const { layer: _layer, ...free } = p;
    return allow({ ...free, level: clampLevelIn(scene, scene.playerLevel ?? 0) });
  },
  pickUpDrop: (p, ctx) => {
    const holder = inventoryHolder(ctx.state, p.sheetId);
    const found = findDrop(ctx.state.scenes, p.dropId);
    if (!holder || !found) return deny('Este item não está mais aqui.');
    // Documento vira página de Anotações (`pickUpDocument`), nunca item de inventário
    if (isDocumentDrop(found.drop)) return deny(NOT_ALLOWED);
    if (!canEditEntry(ctx.state, holder.entry, ctx.viewer)) return deny(NOT_ALLOWED);
    // Item da camada Mapa é cenário e o da camada do Mestre é secreto: o jogador não pega
    if (!isGm(ctx) && (layerOf(found.drop) !== 'tokens' || !dropInView(ctx, p.dropId))) return deny(NOT_ALLOWED);
    return holder.sheet.inventory.some((i) => i.id === p.newEntryId) ? deny('Item já existe.') : allow(p);
  },
  // Documento do chão: um personagem que a conta edita, e (jogador) só o que ele vê na camada Tokens
  pickUpDocument: (p, ctx) => {
    const found = findDrop(ctx.state.scenes, p.dropId);
    if (!found || !isDocumentDrop(found.drop)) return deny('Este documento não está mais aqui.');
    const entry = entryOf(ctx.state, p.sheetId);
    if (!entry || !canHoldDocument(ctx.state, p.sheetId)) return deny('Só personagens guardam documentos.');
    if (!canEditEntry(ctx.state, entry, ctx.viewer)) return deny(NOT_ALLOWED);
    if (!isGm(ctx) && (layerOf(found.drop) !== 'tokens' || !dropInView(ctx, p.dropId))) return deny(NOT_ALLOWED);
    const notes = normalizeSheet(entry.sheet).notes;
    if (notes.length >= MAX_NOTE_PAGES) return deny('As Anotações deste personagem estão cheias.');
    return notes.some((n) => n.id === p.page.id) ? deny('Página já existe.') : allow(p);
  },

  // Névoa e paredes: do mestre; portas, qualquer um na cena aberta
  setFog: gmOnly(),
  setFogMemory: gmOnly(),
  // Na mesa online quem marca a memória é a sala (Room.explore); o mestre só a esquece
  setExplored: gmOnly(),
  // Tamanho do mapa, informado pelo mestre ao abrir a cena (a sala precisa dele para a memória)
  setMapSize: gmOnly(),
  addWall: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    const walls = sceneOf(ctx.state, p.sceneId)?.walls ?? [];
    if (ctx.full || walls.length >= LIMITS.wallsPerScene) return deny(FULL);
    return walls.some((w) => w.id === p.wall.id) ? deny('Parede já existe.') : allow(p);
  },
  updateWall: gmOnly(),
  setDoorOpen: (p, ctx) => {
    const door = sceneOf(ctx.state, p.sceneId)?.walls?.find((w) => w.id === p.doorId);
    if (door?.kind !== 'door') return deny('Porta não encontrada.');
    return inActiveScene(ctx, p.sceneId) ? allow(p) : deny(NOT_ALLOWED);
  },
  removeWall: gmOnly(),

  // Som ambiente: preparação do mestre; a área aponta para um som que existe
  addSoundZone: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    const zones = sceneOf(ctx.state, p.sceneId)?.soundZones ?? [];
    if (ctx.full || zones.length >= LIMITS.soundZonesPerScene) return deny(FULL);
    if (zones.some((z) => z.id === p.zone.id)) return deny('Área já existe.');
    return entryOf(ctx.state, p.zone.entryId)?.kind === 'sound' ? allow(p) : deny('Som não encontrado.');
  },
  updateSoundZone: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    return entryOf(ctx.state, p.zone.entryId)?.kind === 'sound' ? allow(p) : deny('Som não encontrado.');
  },
  removeSoundZone: gmOnly(),

  // Desenhos: qualquer um, na cena aberta
  // (o jogador só na camada Tokens: as outras são do mestre)
  addStroke: (p, ctx) => {
    if (!inActiveScene(ctx, p.sceneId)) return deny(NOT_ALLOWED);
    if (!isGm(ctx) && p.stroke.layer !== undefined) return deny(ONLY_GM);
    const strokes = sceneOf(ctx.state, p.sceneId)?.drawings ?? [];
    if (ctx.full || strokes.length >= LIMITS.strokesPerScene) return deny(FULL);
    return strokes.some((s) => s.id === p.stroke.id) ? deny('Traço já existe.') : allow(p);
  },
  eraseStrokes: (p, ctx) => {
    if (!inActiveScene(ctx, p.sceneId)) return deny(NOT_ALLOWED);
    return isGm(ctx) || !strokesOutsideTokens(ctx.state, p.sceneId, p.strokeIds) ? allow(p) : deny(NOT_ALLOWED);
  },
  restoreStrokes: (p, ctx) => {
    if (!inActiveScene(ctx, p.sceneId) || ctx.full) return deny(NOT_ALLOWED);
    return isGm(ctx) || p.removed.every((r) => r.stroke.layer === undefined) ? allow(p) : deny(NOT_ALLOWED);
  },

  // Anotações: o jogador cria e edita só as públicas, na cena aberta
  addNote: (p, ctx) => {
    if (!inActiveScene(ctx, p.sceneId)) return deny(NOT_ALLOWED);
    const notes = sceneOf(ctx.state, p.sceneId)?.notes ?? [];
    if (ctx.full || notes.length >= LIMITS.notesPerScene) return deny(FULL);
    if (notes.some((n) => n.id === p.note.id)) return deny('Anotação já existe.');
    return allow(isGm(ctx) ? p : { ...p, note: { ...p.note, gmOnly: false } });
  },
  updateNote: (p, ctx) => {
    if (isGm(ctx)) return allow(p);
    const note = sceneOf(ctx.state, p.sceneId)?.notes?.find((n) => n.id === p.noteId);
    if (!note || note.gmOnly || p.patch.gmOnly || !inActiveScene(ctx, p.sceneId)) return deny(NOT_ALLOWED);
    return allow(p);
  },
  removeNote: (p, ctx) => {
    if (isGm(ctx)) return allow(p);
    const note = sceneOf(ctx.state, p.sceneId)?.notes?.find((n) => n.id === p.noteId);
    return note && !note.gmOnly && inActiveScene(ctx, p.sceneId) ? allow(p) : deny(NOT_ALLOWED);
  },

  // Efeitos fixos: quem lançou fica como dono (carimbado pelo servidor)
  addFixedFx: (p, ctx) => {
    if (!inActiveScene(ctx, p.sceneId)) return deny(NOT_ALLOWED);
    const effects = sceneOf(ctx.state, p.sceneId)?.effects ?? [];
    if (ctx.full || effects.length >= LIMITS.fxPerScene) return deny(FULL);
    if (effects.some((f) => f.id === p.fx.id)) return deny('Efeito já existe.');
    return allow({ ...p, fx: { ...p.fx, ownerUserId: ctx.viewer.userId } });
  },
  removeFixedFx: (p, ctx) => {
    const fx = sceneOf(ctx.state, p.sceneId)?.effects?.find((f) => f.id === p.fxId);
    return fx && canRemoveFixedFx(fx, ctx.viewer) ? allow(p) : deny(NOT_ALLOWED);
  },
  clearFixedFx: (p, ctx) => {
    if (isGm(ctx)) return allow(p);
    const effects = sceneOf(ctx.state, p.sceneId)?.effects ?? [];
    const ids = new Set(p.fxIds ?? []);
    const own = !!p.fxIds && effects.filter((f) => ids.has(f.id)).every((f) => canRemoveFixedFx(f, ctx.viewer));
    return own ? allow(p) : deny(NOT_ALLOWED);
  },

  // Barras de Desafio: só o mestre cria, move, configura e marca o avanço
  addChallenge: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    const challenges = sceneOf(ctx.state, p.sceneId)?.challenges ?? [];
    if (ctx.full || challenges.length >= LIMITS.challengesPerScene) return deny(FULL);
    return challenges.some((c) => c.id === p.challenge.id) ? deny('Barra já existe.') : allow(p);
  },
  updateChallenge: gmOnly(),
  removeChallenge: gmOnly(),

  // Rótulos de Cena: só o mestre cria, edita e exclui (todos na cena os veem e usam nas rolagens)
  addSceneTag: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    const tags = sceneOf(ctx.state, p.sceneId)?.sceneTags ?? [];
    if (ctx.full || tags.length >= MAX_SCENE_TAGS) return deny(FULL);
    return tags.some((t) => t.id === p.tag.id) ? deny('Rótulo já existe.') : allow(p);
  },
  updateSceneTag: gmOnly(),
  removeSceneTag: gmOnly(),

  // Chat: autor, conta, papel e horário vêm do servidor (ninguém fala em nome de outro).
  // Privada: só para outra pessoa que está na sala agora; o nome dela também vem do servidor.
  addChatMessage: (p, ctx) => {
    const { to, toName: _toName, ...message } = p.message;
    const target = to === undefined ? undefined : ctx.people?.().find((person) => person.userId === to);
    if (to !== undefined && (!target || to === ctx.viewer.userId)) return deny('Essa pessoa não está na mesa agora.');
    return allow({
      message: {
        ...message,
        at: ctx.now,
        userId: ctx.viewer.userId,
        role: ctx.viewer.role,
        author: isGm(ctx) ? 'Mestre' : ctx.userName,
        ...(target && { to: target.userId, toName: target.role === 'gm' ? 'Mestre' : target.name }),
      },
    });
  },
  clearChat: gmOnly(),

  // Lore e itens da mesa
  setLoreReveal: gmOnly(),
  addTableItem: (p, ctx) => {
    const items = ctx.state.items ?? [];
    if (ctx.full || items.length >= LIMITS.tableItems) return deny(FULL);
    if (items.some((i) => i.id === p.item.id)) return deny('Item já existe.');
    return allow({ item: { ...p.item, ownerUserId: ctx.viewer.userId, createdAt: ctx.now } });
  },
  updateTableItem: (p, ctx) => {
    const item = (ctx.state.items ?? []).find((i) => i.id === p.itemId);
    return canEditTableItem(item, ctx.viewer) ? allow(p) : deny(NOT_ALLOWED);
  },

  // Modo Streamer: a visão de transmissão é do mestre
  setStreamer: gmOnly(),

  // Lista de Habilidades da mesa: só o mestre cria, altera e exclui (os jogadores só leem)
  addSkill: (p, ctx) => {
    if (!isGm(ctx)) return deny(ONLY_GM);
    const skills = ctx.state.skills ?? [];
    if (ctx.full || skills.length >= MAX_SKILLS) return deny(FULL);
    return skills.some((s) => s.id === p.skill.id) ? deny('Habilidade já existe.') : allow(p);
  },
  updateSkill: gmOnly(),
  removeSkill: gmOnly(),

  // Quickbars: cada conta grava só as dela (carimbada aqui); o jogador só põe o que recebe
  setQuickbar: (p, ctx) => {
    const payload = { ...p, userId: ctx.viewer.userId };
    if (isGm(ctx)) return allow(payload);
    // O esquema já conferiu as formas dos efeitos (FX_KINDS)
    const added = addedRefs(ctx.state.quickbars?.[ctx.viewer.userId]?.[p.bar], p.slots as Quickbar);
    if (!added.length) return allow(payload);
    const visible = projectState(ctx.state, ctx.viewer, ctx.playerScene());
    const revealed = new Set(ctx.state.lore?.revealed ?? []);
    const loreVisible = (itemId: string) => {
      const item = ctx.world.item(itemId);
      return !!item && item.type !== 'folder' && canSeeLoreItem(revealed, (id) => ctx.world.parentOf(id), itemId, false, ctx.viewer);
    };
    return added.every((ref) => canPinToQuickbar(ref, visible, ctx.viewer, loreVisible)) ? allow(payload) : deny(NOT_ALLOWED);
  },
};
