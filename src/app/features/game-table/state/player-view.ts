import { Point } from '../../../core/models/geometry.model';
import {
  ChatMessage,
  DoorWall,
  DroppedItem,
  METERS_PER_SQUARE,
  MapNote,
  StoredLayer,
  Stroke,
  TableRole,
} from '../../../core/models/table-session.model';
import { ExploredMask, isExploredAt } from '../utils/fog-memory';
import { Segment, circleTouchesPolygon, computeVisibilityPolygon, pointInPolygon } from '../utils/visibility';
import { levelOf } from './helpers';
import { layerOf } from './layers';
import { ResolvedToken } from './tokens';

/**
 * O que cada papel enxerga no mapa, em funções puras.
 *
 * A tela usa estas funções para esconder o que está sob a névoa, e o servidor usa as MESMAS
 * para montar o estado que envia a cada jogador (`server/src/realtime/projection.ts`):
 * esconder só na tela não basta, porque o jogador pode ler os dados recebidos.
 */

// --- Origens de visão ----------------------------------------------------------

/** Origem de visão: centro do token e alcance em px do mapa. */
export interface VisionSource {
  x: number;
  y: number;
  range: number;
}

/**
 * Origens de visão da camada: os tokens dela com visão ligada (alcance convertido de metros
 * para px do mapa). A visão é do grupo: todo token com visão ligada revela o mapa a todos.
 */
export function visionSourcesOf(tokens: readonly ResolvedToken[], level: number, gridSize: number): VisionSource[] {
  return tokens
    // A camada do Mestre é secreta: os tokens dela não revelam o mapa aos jogadores
    .filter((t) => t.vision.enabled && levelOf(t.placement) === level && layerOf(t.placement) !== 'gm')
    .map((t) => ({ x: t.placement.x, y: t.placement.y, range: (t.vision.range / METERS_PER_SQUARE) * gridSize }));
}

/** Mesmas origens? (igualdade por valor: evita recalcular a visão quando nada que a afeta mudou) */
export function sameVisionSources(a: readonly VisionSource[], b: readonly VisionSource[]): boolean {
  return a.length === b.length && a.every((s, i) => s.x === b[i].x && s.y === b[i].y && s.range === b[i].range);
}

/** Polígonos de visão de cada origem, bloqueados pelos segmentos de parede. */
export function visionPolygonsOf(sources: readonly VisionSource[], segments: Segment[]): Point[][] {
  return sources.map((s) => computeVisibilityPolygon(s, s.range, segments));
}

// --- Visibilidade --------------------------------------------------------------

/** Áreas que os tokens enxergam agora e a memória do que já foi visto. */
export interface FogView {
  /** Névoa ligada na cena. */
  enabled: boolean;
  /** Polígonos de visão dos tokens da camada em foco. */
  polygons: Point[][];
  /** Áreas exploradas (null = memória desligada ou vazia). */
  explored: ExploredMask | null;
}

/** O ponto está em alguma área visível? (sem névoa, tudo é visível) */
export function isPointVisible(p: Point, fog: FogView): boolean {
  if (!fog.enabled) return true;
  return fog.polygons.some((poly) => pointInPolygon(p, poly));
}

/** Visível agora ou numa área já explorada (o jogador lembra o que viu). */
function seenOrExplored(p: Point, fog: FogView): boolean {
  return isPointVisible(p, fog) || (!!fog.explored && isExploredAt(fog.explored, p));
}

/** Fora da camada do Mestre (a secreta): o que pode chegar ao jogador. */
function notSecret(item: { layer?: StoredLayer }): boolean {
  return layerOf(item) !== 'gm';
}

/**
 * Tokens que o papel vê: o jogador nunca vê os da camada do Mestre e, com névoa, só os visíveis
 * agora (personagens sempre aparecem). Visível = qualquer parte do token (círculo de `size`
 * quadrados de diâmetro) dentro de alguma área de visão, não só o centro: um token grande aparece
 * assim que a borda dele entra na visão.
 */
export function visibleTokensFor(tokens: ResolvedToken[], role: TableRole, fog: FogView, gridSize: number): ResolvedToken[] {
  if (role !== 'player') return tokens;
  const open = tokens.every((t) => notSecret(t.placement)) ? tokens : tokens.filter((t) => notSecret(t.placement));
  if (!fog.enabled) return open;
  return open.filter((t) => {
    if (t.entry.kind === 'character') return true;
    const r = (t.size * gridSize) / 2;
    return fog.polygons.some((poly) => circleTouchesPolygon(t.placement, r, poly));
  });
}

/** Itens no chão que o papel vê: o jogador nunca vê os da camada do Mestre e, com névoa, só os que algum token enxerga agora. */
export function visibleDropsFor(drops: DroppedItem[], role: TableRole, fog: FogView): DroppedItem[] {
  if (role !== 'player') return drops;
  const open = drops.every(notSecret) ? drops : drops.filter(notSecret);
  return fog.enabled ? open.filter((d) => isPointVisible(d, fog)) : open;
}

/** Desenhos do andar `level` (sem andar = térreo); o jogador não vê os da camada do Mestre. */
export function visibleStrokesFor(strokes: readonly Stroke[], role: TableRole, level: number): Stroke[] {
  return strokes.filter((s) => levelOf(s) === level && (role !== 'player' || notSecret(s)));
}

/** Anotações que o papel vê: o jogador não vê as "só mestre" nem as fora da visão e da memória. */
export function visibleNotesFor(notes: MapNote[], role: TableRole, fog: FogView): MapNote[] {
  if (role !== 'player') return notes;
  return notes.filter((n) => !n.gmOnly && seenOrExplored(n, fog));
}

/**
 * Portas que o papel vê: o jogador, com névoa, só as que algum token enxerga agora
 * (`seenNow`, teste de segmento) ou cujo meio está numa área explorada.
 */
export function visibleDoorsFor(
  doors: DoorWall[],
  role: TableRole,
  fog: FogView,
  seenNow: (door: DoorWall) => boolean,
): DoorWall[] {
  if (role !== 'player' || !fog.enabled) return doors;
  return doors.filter((d) => seenNow(d) || (!!fog.explored && isExploredAt(fog.explored, midpoint(d.points))));
}

// --- Chat --------------------------------------------------------------------

/**
 * Mensagem do chat que a conta vê: a pública, a que ela mandou e a privada para ela. A privada
 * (`to`) fica escondida de todos os outros, inclusive do mestre quando ele não é parte dela e
 * da visão do streamer (conta fictícia). Vale para o mestre também: o servidor reaplica.
 */
export function chatVisibleTo(message: ChatMessage, userId: string | undefined): boolean {
  return !message.to || message.userId === userId || message.to === userId;
}

/** Chat que a conta vê (o mesmo array se nada for escondido). */
export function visibleChat(chat: ChatMessage[], userId: string | undefined): ChatMessage[] {
  return chat.every((m) => chatVisibleTo(m, userId)) ? chat : chat.filter((m) => chatVisibleTo(m, userId));
}

function midpoint([a, b]: Point[]): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
