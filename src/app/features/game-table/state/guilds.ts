import { GuildSheet, normalizeGuild } from '../../../core/models/guild.model';
import { TableState } from '../../../core/models/table-session.model';
import { applyFieldPatch } from './sheets';

/**
 * Comandos da ficha de guilda (`TableEntry.guild`). Como a ficha de personagem, a guilda é gravada
 * por campo: vários membros mexendo em partes diferentes ao mesmo tempo não apagam a alteração um
 * do outro. A lista de membros é um comando à parte, só do mestre (conferido no servidor).
 */

/** Campos alterados da guilda; `null` = campo apagado (ex.: a imagem). */
export type GuildPatch = { [K in keyof GuildSheet]?: GuildSheet[K] | null };

/** Patch pronto para enviar: `undefined` (campo apagado na tela) vira `null`. */
export function guildPatchOf(patch: Partial<GuildSheet>): GuildPatch {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch) as [string, unknown][]) out[key] = value === undefined ? null : value;
  return out;
}

/** Altera só os campos enviados da guilda `entryId` (juntados à guilda atual). */
export function patchGuild(state: TableState, p: { entryId: string; patch: GuildPatch }): TableState {
  if (!Object.keys(p.patch).length) return state;
  const entry = state.entries.find((e) => e.id === p.entryId);
  if (entry?.kind !== 'guild') return state;
  return {
    ...state,
    entries: state.entries.map((e) => (e.id === p.entryId ? { ...e, guild: applyFieldPatch(normalizeGuild(e.guild), p.patch) } : e)),
  };
}

/** Define as contas que fazem parte da guilda (valor final; lista vazia = nenhum membro). */
export function setGuildMembers(state: TableState, p: { entryId: string; userIds: string[] }): TableState {
  const entry = state.entries.find((e) => e.id === p.entryId);
  if (entry?.kind !== 'guild') return state;
  const userIds = [...new Set(p.userIds)];
  return {
    ...state,
    entries: state.entries.map((e) => {
      if (e.id !== p.entryId) return e;
      const { memberUserIds: _old, ...rest } = e;
      return userIds.length ? { ...rest, memberUserIds: userIds } : rest;
    }),
  };
}
