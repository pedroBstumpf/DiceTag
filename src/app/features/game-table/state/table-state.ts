import {
  DEFAULT_SOUND_VOLUME,
  DEFAULT_STATUS_MAX,
  Scene,
  TableEntry,
  TableLore,
  TableState,
  defaultToken,
  hasSheet,
  rebaseStatusBars,
  withStatusBars,
} from '../../../core/models/table-session.model';
import { validChallenges } from './challenges';
import { normalizeQuickbars } from './quickbar';

/** Mesa nova (ou sem dados salvos). Já nasce no padrão atual das barras de status. */
export const EMPTY_STATE: TableState = { scenes: [], activeSceneId: null, entries: [], statusBase: DEFAULT_STATUS_MAX };

/** Aba Lore sem nada revelado. */
export const EMPTY_LORE: TableLore = { revealed: [] };

/**
 * Completa um estado salvo com os valores padrão dos campos novos.
 * Mesas criadas em versões antigas continuam abrindo sem erro.
 */
export function normalizeState(raw: TableState | undefined): TableState {
  if (!raw) return EMPTY_STATE;
  const state: TableState = {
    ...raw,
    // Mesas antigas tinham pastas e nomes próprios na aba Lore; hoje ela espelha o mundo
    // e a mesa guarda só as pastas reveladas
    lore: { revealed: raw.lore?.revealed ?? [] },
    scenes: raw.scenes.map((sc) => ({
      ...sc,
      tokens: sc.tokens ?? [],
      fog: sc.fog ?? { enabled: false },
      walls: sc.walls ?? [],
      drawings: sc.drawings ?? [],
      notes: sc.notes ?? [],
      // Barras de Desafio estragadas não abrem (só a cena que tem barras ganha o campo)
      ...(sc.challenges ? { challenges: validChallenges(sc.challenges) } : {}),
    })),
    entries: raw.entries.map((e) => {
      if (e.kind === 'sound') return { ...e, volume: e.volume ?? DEFAULT_SOUND_VOLUME, loop: e.loop ?? true };
      // Personagens e NPCs sempre têm as barras de status (Corpo, Mente, Espírito) no token
      if (hasSheet(e.kind)) {
        const token = e.token ?? defaultToken(e.kind);
        return { ...e, token: { ...token, bars: withStatusBars(token.bars) } };
      }
      return e;
    }),
    // Quickbars com formas estragadas (barras ou espaços a mais/menos) abrem corrigidas
    ...(raw.quickbars ? { quickbars: normalizeQuickbars(raw.quickbars) } : {}),
  };
  return state.statusBase === DEFAULT_STATUS_MAX ? state : rebaseTable(state);
}

// --- Padrão 12 das barras de status ---------------------------------------------

/**
 * Mesa de antes do padrão 12: as barras de status ainda cheias no padrão antigo (24 + raça)
 * passam ao atual, nas fichas e nas cópias dos tokens de NPC. Roda uma vez (marca `statusBase`).
 */
function rebaseTable(state: TableState): TableState {
  const entries = state.entries.map(rebaseEntry);
  const sheets = new Map(entries.map((e) => [e.id, e.sheet]));
  const scenes = state.scenes.map((sc): Scene => ({
    ...sc,
    tokens: sc.tokens?.map((t) =>
      t.bars ? { ...t, bars: rebaseStatusBars(t.bars, (t.sheet ?? sheets.get(t.entryId))?.appliedRaces) } : t,
    ),
  }));
  return { ...state, entries, scenes, statusBase: DEFAULT_STATUS_MAX };
}

/** Barras do token da ficha (personagem ou NPC) no padrão atual. */
function rebaseEntry(entry: TableEntry): TableEntry {
  if (!hasSheet(entry.kind) || !entry.token) return entry;
  const bars = rebaseStatusBars(entry.token.bars, entry.sheet?.appliedRaces);
  return bars === entry.token.bars ? entry : { ...entry, token: { ...entry.token, bars } };
}
