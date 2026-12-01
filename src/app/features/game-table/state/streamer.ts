import { Point } from '../../../core/models/geometry.model';
import {
  ChatMessage,
  STREAMER_DEFAULTS,
  STREAMER_MAX_HOLD,
  STREAMER_MIN_HOLD,
  StreamerEvent,
  StreamerSettings,
  TableState,
  isDown,
} from '../../../core/models/table-session.model';
import { tokenSheetPlacement } from './helpers';
import { ResolvedToken } from './tokens';

/**
 * Modo Streamer: a configuração gravada na mesa (comando `setStreamer`, só o mestre) e as regras
 * puras da aba do streamer, que compara cada estado recebido com o anterior para achar o que
 * acabou de acontecer (rolagem, item posto no mapa, personagem caído) e onde a câmera deve ir.
 * Os efeitos especiais não estão no estado: chegam pelo evento da sala.
 */

// --- Configuração ------------------------------------------------------------------

/** Configuração com os padrões preenchidos e o tempo limitado (mesas antigas não têm). */
export function normalizeStreamer(saved?: Partial<StreamerSettings>): StreamerSettings {
  const hold = Number(saved?.holdSeconds);
  return {
    camera: saved?.camera === 'follow' || saved?.camera === 'fixed' ? saved.camera : 'auto',
    ...(saved?.followTokenId && { followTokenId: saved.followTokenId }),
    events: { ...STREAMER_DEFAULTS.events, ...saved?.events },
    showRolls: saved?.showRolls ?? STREAMER_DEFAULTS.showRolls,
    holdSeconds: Number.isFinite(hold) ? Math.min(STREAMER_MAX_HOLD, Math.max(STREAMER_MIN_HOLD, Math.round(hold))) : STREAMER_DEFAULTS.holdSeconds,
  };
}

/** Comando `setStreamer`: grava a configuração inteira (valor final). Igual = mesmo estado. */
export function setStreamer(state: TableState, { settings }: { settings: StreamerSettings }): TableState {
  const next = normalizeStreamer(settings);
  if (JSON.stringify(normalizeStreamer(state.streamer)) === JSON.stringify(next)) return state;
  return { ...state, streamer: next };
}

// --- Acontecimentos ------------------------------------------------------------------

/** O que a aba precisa lembrar de um estado para achar o que mudou no seguinte. */
export interface StreamerSnapshot {
  sceneId: string | null;
  chatIds: ReadonlySet<string>;
  dropIds: ReadonlySet<string>;
  /** Tokens de personagem caídos (ids das colocações). */
  down: ReadonlySet<string>;
  /** Posição de cada token da cena (id da colocação → centro). */
  positions: ReadonlyMap<string, Point>;
}

/** Um acontecimento para mostrar: onde a câmera vai (null = não se move) e a legenda ('' = sem legenda). */
export interface StreamerFocus {
  kind: StreamerEvent;
  at: Point | null;
  label: string;
  /** Rolagem: a mensagem do chat (o cartão). */
  message?: ChatMessage;
  /**
   * Movimento: os tokens que andaram (ids ordenados, juntos). O mesmo grupo andando de novo
   * continua o mesmo acontecimento: a câmera segue em vez de entrar na fila.
   */
  follow?: string;
}

/** Retrato do estado para a próxima comparação. `tokens` = tokens da cena aberta. */
export function streamerSnapshot(state: TableState, tokens: readonly ResolvedToken[]): StreamerSnapshot {
  const scene = state.scenes.find((s) => s.id === state.activeSceneId);
  return {
    sceneId: scene?.id ?? null,
    chatIds: new Set((state.chat ?? []).map((m) => m.id)),
    dropIds: new Set((scene?.drops ?? []).map((d) => d.id)),
    down: new Set(tokens.filter((t) => t.entry.kind === 'character' && isDown(t.bars)).map((t) => t.placement.id)),
    positions: new Map(tokens.map((t) => [t.placement.id, { x: t.placement.x, y: t.placement.y }])),
  };
}

/**
 * Acontecimentos novos desde `prev`, na ordem: rolagens, movimento, itens, quedas. Sem retrato
 * anterior ou com outra cena aberta, nada (o que já existia não é novidade). Rolagem entra se o
 * cartão é mostrado ou se ela move a câmera; os outros, só se movem a câmera. Tokens que andaram
 * no mesmo estado (um grupo movido junto) viram um acontecimento só, no centro deles.
 */
export function streamerFocuses(
  prev: StreamerSnapshot | null,
  state: TableState,
  tokens: readonly ResolvedToken[],
  settings: StreamerSettings,
): StreamerFocus[] {
  const next = streamerSnapshot(state, tokens);
  if (!prev || prev.sceneId !== next.sceneId) return [];
  const focuses: StreamerFocus[] = [];

  if (settings.showRolls || settings.events.rolls) {
    for (const message of state.chat ?? []) {
      if (!message.roll || prev.chatIds.has(message.id)) continue;
      const token = message.sheetId ? tokenOfSheet(message.sheetId, tokens) : undefined;
      focuses.push({
        kind: 'rolls',
        at: settings.events.rolls && token ? { x: token.placement.x, y: token.placement.y } : null,
        label: `${message.author} · ${message.roll.action}`,
        message,
      });
    }
  }
  if (settings.events.moves) {
    const moved = tokens.filter((t) => {
      const before = prev.positions.get(t.placement.id);
      return before && (before.x !== t.placement.x || before.y !== t.placement.y);
    });
    if (moved.length) {
      const at = {
        x: moved.reduce((sum, t) => sum + t.placement.x, 0) / moved.length,
        y: moved.reduce((sum, t) => sum + t.placement.y, 0) / moved.length,
      };
      const follow = moved.map((t) => t.placement.id).sort().join(',');
      focuses.push({ kind: 'moves', at, label: '', follow });
    }
  }
  if (settings.events.drops) {
    const scene = state.scenes.find((s) => s.id === next.sceneId);
    for (const drop of scene?.drops ?? []) {
      if (prev.dropIds.has(drop.id)) continue;
      focuses.push({ kind: 'drops', at: { x: drop.x, y: drop.y }, label: drop.item.name ? `${drop.item.name} no mapa` : 'Um item apareceu no mapa' });
    }
  }
  if (settings.events.down) {
    for (const token of tokens) {
      if (!next.down.has(token.placement.id) || prev.down.has(token.placement.id)) continue;
      focuses.push({ kind: 'down', at: { x: token.placement.x, y: token.placement.y }, label: `${token.name} caiu!` });
    }
  }
  return focuses;
}

/** Token de uma ficha na cena: `npc:<id>` = aquele token; senão, o primeiro token da ficha. */
export function tokenOfSheet(sheetId: string, tokens: readonly ResolvedToken[]): ResolvedToken | undefined {
  const placementId = tokenSheetPlacement(sheetId);
  return placementId ? tokens.find((t) => t.placement.id === placementId) : tokens.find((t) => t.entry.id === sheetId);
}
