import {
  DEFAULT_TOKEN_SPEED,
  SceneLayer,
  TableEntry,
  TableEntryKind,
  TableState,
  TokenBar,
  TokenPlacement,
  TokenSettings,
  TokenTag,
  TokenVision,
} from '../../../core/models/table-session.model';
import { findPlacement, mapPlacement, mapScene, moveInList } from './helpers';
import { withLayer } from './layers';

/**
 * Tokens no mapa: comandos (colocar, mover, alterar, remover) e a regra de vínculo
 * entre o token colocado e a ficha, em funções puras.
 */

/**
 * Token com as configurações efetivas (regra de vínculo já aplicada).
 * É o que o mapa e a janela "Token" exibem.
 */
export interface ResolvedToken {
  placement: TokenPlacement;
  entry: TableEntry;
  /** Nome exibido (NPC: o nome próprio do token, se houver). */
  name: string;
  /** Personagem: alterações valem para a ficha e todos os tokens dela. */
  linked: boolean;
  blobId?: string;
  size: number;
  vision: TokenVision;
  /** Quadrados por segundo com WASD/setas (sempre da ficha). */
  speed: number;
  bars: TokenBar[];
  tags: TokenTag[];
}

/** Campos do token editáveis pela ficha ou pela janela "Token". */
export type TokenPatch = Partial<Pick<TokenSettings, 'size' | 'vision' | 'speed' | 'bars' | 'tags'>>;

/** Campos de um token colocado que podem ser alterados (id e ficha de origem são fixos). */
export type PlacementPatch = Partial<Omit<TokenPlacement, 'id' | 'entryId'>>;

// --- Regra de vínculo --------------------------------------------------------

/**
 * Configurações efetivas de um token colocado — único lugar da regra de vínculo:
 * - Personagem: tamanho, visão, barras e etiquetas vêm sempre da ficha (`settings`).
 * - NPC: usa os valores próprios da colocação (copiados ao colocar); sem eles, os da ficha.
 * Imagem e velocidade vêm sempre da ficha.
 */
export function resolveToken(placement: TokenPlacement, entry: TableEntry, settings: TokenSettings): ResolvedToken {
  const linked = entry.kind === 'character';
  return {
    placement,
    entry,
    name: placement.name ?? entry.name,
    linked,
    blobId: settings.blobId,
    vision: linked ? settings.vision : (placement.vision ?? settings.vision),
    speed: settings.speed ?? DEFAULT_TOKEN_SPEED,
    size: linked ? settings.size : (placement.size ?? settings.size),
    bars: linked ? settings.bars : (placement.bars ?? settings.bars),
    tags: linked ? settings.tags : (placement.tags ?? settings.tags),
  };
}

/**
 * Para onde vai cada campo alterado num token: personagem grava tudo na ficha (vale para
 * todos os tokens dele); NPC grava a velocidade na ficha e o resto (inclusive a visão) só neste token.
 */
export function splitTokenPatch(
  kind: TableEntryKind,
  patch: TokenPatch,
): { settings: Partial<TokenSettings> | null; placement: PlacementPatch | null } {
  if (kind === 'character') return { settings: patch, placement: null };
  const { speed, ...own } = patch;
  return {
    settings: speed !== undefined ? { speed } : null,
    placement: Object.keys(own).length ? own : null,
  };
}

/**
 * Cópia exata de um token colocado (Ctrl+C / Ctrl+V): tudo dele (tamanho, visão, barras,
 * etiquetas, nome próprio, ficha do NPC, liberações aos jogadores), com outro id, posição, andar e
 * camada. Objeto novo em profundidade: alterar a cópia não mexe no original.
 * As imagens do inventário continuam com os mesmos `blobId`: quem cola as duplica.
 */
export function copyPlacement(
  source: TokenPlacement,
  at: { id: string; x: number; y: number; level: number; layer?: SceneLayer },
): TokenPlacement {
  const { level: _level, ...copy } = structuredClone(source);
  return withLayer({ ...copy, id: at.id, x: at.x, y: at.y, ...(at.level > 0 && { level: at.level }) }, at.layer ?? 'tokens');
}

// --- Comandos ----------------------------------------------------------------

/** Coloca um token (já montado: id, posição, camada e, no NPC, as cópias) na cena. */
export function placeToken(state: TableState, p: { sceneId: string; placement: TokenPlacement }): TableState {
  return mapScene(state, p.sceneId, (sc) => ({ ...sc, tokens: [...(sc.tokens ?? []), p.placement] }));
}

export function updatePlacement(state: TableState, p: { placementId: string; patch: PlacementPatch }): TableState {
  return mapPlacement(state, p.placementId, (t) => ({ ...t, ...p.patch }));
}

/** Move o token (travado: fica onde está, mesmo estado). */
export function moveToken(state: TableState, p: { placementId: string; x: number; y: number }): TableState {
  const token = findPlacement(state.scenes, p.placementId);
  if (!token || isTokenLocked(token)) return state;
  return mapPlacement(state, p.placementId, (t) => ({ ...t, x: p.x, y: p.y }));
}

/** Move vários tokens de uma vez (grupo selecionado): um comando só, com a posição final de cada um; os travados ficam. */
export function moveTokens(state: TableState, { moves }: { moves: { placementId: string; x: number; y: number }[] }): TableState {
  return moves.reduce((s, m) => moveToken(s, m), state);
}

/** Remove o token do mapa (a ficha continua). */
export function removeToken(state: TableState, { placementId }: { placementId: string }): TableState {
  return {
    ...state,
    scenes: state.scenes.map((sc) =>
      sc.tokens?.some((t) => t.id === placementId) ? { ...sc, tokens: sc.tokens.filter((t) => t.id !== placementId) } : sc,
    ),
  };
}

/**
 * Mestre: deixa a ficha ou o inventário de um token de NPC visível aos jogadores (`value: true`) ou
 * só do mestre. Leva o valor final, não "alternar"; desligado = campo ausente; já assim = estado igual.
 */
export function setTokenPublic(
  state: TableState,
  p: { placementId: string; part: 'sheet' | 'inventory'; value: boolean },
): TableState {
  const token = findPlacement(state.scenes, p.placementId);
  const field = p.part === 'sheet' ? 'sheetPublic' : 'inventoryPublic';
  if (!token || !!token[field] === p.value) return state;
  return mapPlacement(state, p.placementId, (t) => ({ ...t, [field]: p.value || undefined }));
}

// --- Ordem, trava e transformação ----------------------------------------------

/**
 * Posição do token na lista da cena (a ordem em que são desenhados: o último fica por cima).
 * Leva o índice final (0 = atrás de todos), não "um passo": dois cliques juntos não se somam.
 */
export function setTokenOrder(state: TableState, p: { placementId: string; index: number }): TableState {
  const scene = state.scenes.find((sc) => sc.tokens?.some((t) => t.id === p.placementId));
  if (!scene?.tokens) return state;
  const tokens = moveInList(scene.tokens, p.placementId, p.index);
  return tokens === scene.tokens ? state : mapScene(state, scene.id, (sc) => ({ ...sc, tokens }));
}

/** O token está travado no lugar (não muda de posição). */
export function isTokenLocked(placement: TokenPlacement): boolean {
  return !!placement.locked;
}

/** Trava ou destrava o token (valor final; destravado = campo ausente; já assim = mesmo estado). */
export function setTokenLock(state: TableState, p: { placementId: string; locked: boolean }): TableState {
  const token = findPlacement(state.scenes, p.placementId);
  if (!token || isTokenLocked(token) === p.locked) return state;
  return mapPlacement(state, p.placementId, ({ locked: _old, ...t }) => (p.locked ? { ...t, locked: true } : t));
}

/** Transformação da imagem do token (espelhos e giro), com os valores padrão preenchidos. */
export interface TokenTransform {
  flipX: boolean;
  flipY: boolean;
  /** Graus inteiros, de 0 a 359. */
  rotation: number;
}

/** Giro em graus inteiros de 0 a 359 (qualquer número: -90 → 270, 370 → 10). */
export function normalizeRotation(degrees: number): number {
  const deg = Math.round(Number.isFinite(degrees) ? degrees : 0) % 360;
  return deg < 0 ? deg + 360 : deg;
}

export function transformOf(placement: TokenPlacement): TokenTransform {
  return { flipX: !!placement.flipX, flipY: !!placement.flipY, rotation: normalizeRotation(placement.rotation ?? 0) };
}

/**
 * Espelhos e giro da imagem do token (valores finais). Valores neutros (sem espelho, giro 0)
 * ficam ausentes; sem mudança = mesmo estado.
 */
export function setTokenTransform(state: TableState, p: { placementId: string } & TokenTransform): TableState {
  const token = findPlacement(state.scenes, p.placementId);
  if (!token) return state;
  const next: TokenTransform = { flipX: p.flipX, flipY: p.flipY, rotation: normalizeRotation(p.rotation) };
  const now = transformOf(token);
  if (now.flipX === next.flipX && now.flipY === next.flipY && now.rotation === next.rotation) return state;
  return mapPlacement(state, p.placementId, ({ flipX: _x, flipY: _y, rotation: _r, ...t }) => ({
    ...t,
    ...(next.flipX && { flipX: true }),
    ...(next.flipY && { flipY: true }),
    ...(next.rotation && { rotation: next.rotation }),
  }));
}
