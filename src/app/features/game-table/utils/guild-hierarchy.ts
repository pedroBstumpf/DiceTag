import { GUILD_RANK_MAX_MEMBERS, GuildMember, GuildRank } from '../../../core/models/guild.model';

/**
 * Hierarquia da guilda (aba Hierarquia): linhas de cima para baixo (a primeira é o topo), cada uma
 * com um cargo e até GUILD_RANK_MAX_MEMBERS cards. Funções puras sobre a lista; quem chama grava
 * com `updateGuild(id, { hierarchy })` e apaga as imagens devolvidas em `blobIds`.
 */

/** Resultado de tirar algo: a hierarquia nova e as imagens de cards de imagem que saíram dela. */
export interface HierarchyRemoval {
  hierarchy: GuildRank[];
  blobIds: string[];
}

/** Imagens próprias dos cards (cards de personagem/NPC usam a imagem da ficha, que não é da guilda). */
function imagesOf(members: readonly GuildMember[]): string[] {
  return members.flatMap((m) => (!m.entryId && m.blobId ? [m.blobId] : []));
}

/** Nova linha, no fim (sem cargo nem cards). */
export function addRank(hierarchy: readonly GuildRank[], id: string): GuildRank[] {
  return [...hierarchy, { id, title: '', members: [] }];
}

/** Troca o cargo da linha. */
export function updateRank(hierarchy: readonly GuildRank[], rankId: string, title: string): GuildRank[] {
  return hierarchy.map((r) => (r.id === rankId ? { ...r, title } : r));
}

/** Sobe (-1) ou desce (+1) a linha; nas pontas, a mesma lista. */
export function moveRank<T extends readonly GuildRank[]>(hierarchy: T, rankId: string, delta: -1 | 1): T | GuildRank[] {
  const from = hierarchy.findIndex((r) => r.id === rankId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= hierarchy.length) return hierarchy;
  const next = [...hierarchy];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** Tira a linha e devolve as imagens dos cards de imagem dela. */
export function removeRank(hierarchy: readonly GuildRank[], rankId: string): HierarchyRemoval {
  const rank = hierarchy.find((r) => r.id === rankId);
  return { hierarchy: hierarchy.filter((r) => r.id !== rankId), blobIds: rank ? imagesOf(rank.members) : [] };
}

/** Põe um card na linha: a mesma lista se ela está cheia ou se a ficha já está nela. */
export function addMember<T extends readonly GuildRank[]>(hierarchy: T, rankId: string, member: GuildMember): T | GuildRank[] {
  const rank = hierarchy.find((r) => r.id === rankId);
  if (!rank || rank.members.length >= GUILD_RANK_MAX_MEMBERS) return hierarchy;
  if (member.entryId && rank.members.some((m) => m.entryId === member.entryId)) return hierarchy;
  return hierarchy.map((r) => (r.id === rankId ? { ...r, members: [...r.members, member] } : r));
}

/** Troca a legenda de um card de imagem. */
export function updateMember(hierarchy: readonly GuildRank[], rankId: string, memberId: string, name: string): GuildRank[] {
  return hierarchy.map((r) =>
    r.id === rankId ? { ...r, members: r.members.map((m) => (m.id === memberId ? { ...m, name } : m)) } : r,
  );
}

/** Tira um card e devolve a imagem dele, se for um card de imagem. */
export function removeMember(hierarchy: readonly GuildRank[], rankId: string, memberId: string): HierarchyRemoval {
  const member = hierarchy.find((r) => r.id === rankId)?.members.find((m) => m.id === memberId);
  return {
    hierarchy: hierarchy.map((r) => (r.id === rankId ? { ...r, members: r.members.filter((m) => m.id !== memberId) } : r)),
    blobIds: member ? imagesOf([member]) : [],
  };
}

/** Cards que aparecem: os de imagem e os de fichas que ainda existem (`entryIds`). */
export function liveMembers(rank: GuildRank, entryIds: ReadonlySet<string>): GuildMember[] {
  return rank.members.filter((m) => !m.entryId || entryIds.has(m.entryId));
}
