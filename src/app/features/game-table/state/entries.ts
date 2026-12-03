import { TableEntry, TableState } from '../../../core/models/table-session.model';
import { NoPayload, clamp01 } from './helpers';

/** Comandos dos arquivos da mesa (fichas, NPCs, sons, automações) e do volume mestre. */

export function addEntry(state: TableState, { entry }: { entry: TableEntry }): TableState {
  return { ...state, entries: [...state.entries, entry] };
}

export function updateEntry(
  state: TableState,
  p: { entryId: string; patch: Partial<Omit<TableEntry, 'id' | 'kind'>> },
): TableState {
  return { ...state, entries: state.entries.map((e) => (e.id === p.entryId ? { ...e, ...p.patch } : e)) };
}

/**
 * Mestre: atribui a ficha a um jogador (valor final; `null` = ninguém). Personagem: o dono
 * (`ownerUserId`); NPC: quem controla (`controllerUserId`, vale para todos os tokens dele). Outros
 * tipos e valor igual ao atual devolvem o mesmo estado.
 */
export function assignEntry(state: TableState, p: { entryId: string; userId: string | null }): TableState {
  const entry = state.entries.find((e) => e.id === p.entryId);
  const field = entry?.kind === 'character' ? 'ownerUserId' : entry?.kind === 'npc' ? 'controllerUserId' : null;
  if (!entry || !field || (entry[field] ?? null) === p.userId) return state;
  return {
    ...state,
    entries: state.entries.map((e) => {
      if (e.id !== p.entryId) return e;
      const { [field]: _old, ...rest } = e;
      return p.userId ? { ...rest, [field]: p.userId } : rest;
    }),
  };
}

/** Exclui o arquivo, as ações dele e, em todas as cenas, os tokens e as áreas de som ambiente dele. */
export function removeEntry(state: TableState, { entryId }: { entryId: string }): TableState {
  return {
    ...state,
    entries: state.entries.filter((e) => e.id !== entryId && e.ownerEntryId !== entryId),
    ...(state.playing?.some((p) => p.entryId === entryId) && { playing: state.playing.filter((p) => p.entryId !== entryId) }),
    scenes: state.scenes.map((sc) => {
      const tokens = sc.tokens?.some((t) => t.entryId === entryId);
      const zones = sc.soundZones?.some((z) => z.entryId === entryId);
      if (!tokens && !zones) return sc;
      return {
        ...sc,
        ...(tokens && { tokens: sc.tokens?.filter((t) => t.entryId !== entryId) }),
        ...(zones && { soundZones: sc.soundZones?.filter((z) => z.entryId !== entryId) }),
      };
    }),
  };
}

/** Volume mestre dos sons (0–1). */
export function setSoundMaster(state: TableState, { volume }: { volume: number }): TableState {
  return { ...state, soundMaster: clamp01(volume) };
}

/**
 * Mesa online: toca ou para um som para todos. `startedAt` (carimbado pelo servidor) é o que faz
 * quem entra depois ouvir o mesmo ponto da faixa. Tocar de novo recomeça do início.
 * Avançar ou voltar a faixa = tocar de novo com `offset` (ms desde o começo da faixa): o servidor
 * carimba `startedAt` = agora − `offset`, e todas as máquinas pulam para esse ponto.
 */
export function setSoundPlaying(
  state: TableState,
  p: { entryId: string; playing: boolean; startedAt: number; offset?: number },
): TableState {
  const others = (state.playing ?? []).filter((s) => s.entryId !== p.entryId);
  if (p.playing) return { ...state, playing: [...others, { entryId: p.entryId, startedAt: p.startedAt }] };
  return others.length === (state.playing?.length ?? 0) ? state : { ...state, playing: others };
}

/** Mesa online: para todos os sons. */
export function stopAllSounds(state: TableState, _payload: NoPayload): TableState {
  return state.playing?.length ? { ...state, playing: [] } : state;
}
