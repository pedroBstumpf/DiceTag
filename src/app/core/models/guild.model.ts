import { Tag } from './tag.model';
import {
  CharacterRelation,
  CharacterSheet,
  CharacterStudy,
  InventoryEntry,
  NotePage,
  SHEET_STUDY_COUNT,
  SHEET_THEME_COUNT,
  TokenBar,
  defaultSheet,
  withFixedNotePages,
} from './table-session.model';

/**
 * Ficha de guilda: o terceiro tipo de ficha da mesa (além de personagem e NPC), com modelo
 * próprio. O mestre a cria e escolhe as contas que fazem parte dela (`TableEntry.memberUserIds`);
 * os membros veem, editam e rolam pela guilda.
 *
 * Os níveis dos aspectos e do defeito ficam guardados de 1 a 6 (os mesmos losangos da ficha de
 * personagem) e valem o dobro (`GUILD_LEVEL_STEP`): de 2 a 12. Para reaproveitar inventário,
 * anotações, equipados e rolagens, a guilda pode ser vista como uma ficha comum (`guildAsSheet`).
 *
 * Puro (sem Angular): o servidor importa as mesmas funções.
 */

// --- Constantes ----------------------------------------------------------------

/** Quanto vale cada nível de aspecto ou defeito da guilda. */
export const GUILD_LEVEL_STEP = 2;
/** Máximo de cards por linha da hierarquia. */
export const GUILD_RANK_MAX_MEMBERS = 7;
/** Quantidade fixa de cards de "Pesquisas e Construções". */
export const GUILD_RESEARCH_COUNT = SHEET_STUDY_COUNT;
/** Valor máximo inicial das barras de status da guilda (personagens e NPCs começam em 12). */
export const GUILD_STATUS_MAX = 24;

/** Barras de status fixas da guilda, na ordem da ficha. */
export const GUILD_STATUS_BARS = [
  { id: 'guild-defense', label: 'Defesa', color: '#ef4444' },
  { id: 'guild-intrigue', label: 'Intriga', color: '#22c55e' },
  { id: 'guild-magic', label: 'Magia', color: '#4f86f7' },
  { id: 'guild-wealth', label: 'Riqueza', color: '#a855f7' },
  { id: 'guild-population', label: 'População', color: '#eab308' },
] as const;

// --- Tipos ---------------------------------------------------------------------

/** Aspecto de um tema (nível 1 a 6) ou o defeito dele (nível -1 a -6). Vale o nível × 2. */
export interface GuildAspect {
  id: string;
  text: string;
  level: number;
}

/** Tema da guilda: aspectos, UM defeito e um objetivo (avanço e abandono, como o do personagem). */
export interface GuildTheme {
  id: string;
  name: string;
  tags: GuildAspect[];
  flaw: GuildAspect;
  goal: string;
  goalProgress: number;
  goalAbandon: number;
}

/**
 * Card da hierarquia: um personagem ou NPC da mesa (`entryId`; imagem e nome vêm da ficha dele)
 * ou uma imagem enviada (`blobId`) com legenda (`name`).
 */
export interface GuildMember {
  id: string;
  entryId?: string;
  blobId?: string;
  name?: string;
}

/** Linha da hierarquia: um cargo e até GUILD_RANK_MAX_MEMBERS cards. A primeira linha é o topo. */
export interface GuildRank {
  id: string;
  title: string;
  members: GuildMember[];
}

/** Ficha da guilda (`TableEntry.guild`). */
export interface GuildSheet {
  /** Imagem da guilda. */
  blobId?: string;
  relations: CharacterRelation[];
  /** As cinco barras de status (GUILD_STATUS_BARS). */
  bars: TokenBar[];
  /** Etiquetas do card de Status (entram nas rolagens como as do personagem). */
  tags: Tag[];
  /** Sempre SHEET_THEME_COUNT temas. */
  themes: GuildTheme[];
  /** Sempre GUILD_RESEARCH_COUNT cards de "Pesquisas e Construções" (mesma regra dos Estudos). */
  researches: CharacterStudy[];
  inventory: InventoryEntry[];
  /** Tesouro da guilda. */
  eiros: number;
  /** Anotações dos membros (com as páginas fixas Background e Jornal). */
  notes: NotePage[];
  hierarchy: GuildRank[];
}

// --- Leitura -------------------------------------------------------------------

/** Valor de um nível guardado (1–6 ou -1 a -6): o dobro. */
export function guildValue(level: number): number {
  return level * GUILD_LEVEL_STEP;
}

/** Defeito vazio do tema `i` (0-based). */
function emptyFlaw(i: number): GuildAspect {
  return { id: `flaw-${i + 1}`, text: '', level: -1 };
}

/** A barra é uma das cinco fixas da guilda? */
export function isGuildBar(bar: TokenBar): boolean {
  return GUILD_STATUS_BARS.some((s) => s.id === bar.id);
}

/** As cinco barras fixas no início (rótulo e cor fixos; valor e máximo salvos mantidos). */
export function withGuildBars(bars: readonly TokenBar[]): TokenBar[] {
  const status = GUILD_STATUS_BARS.map((s) => {
    const saved = bars.find((b) => b.id === s.id);
    return { ...s, value: saved?.value ?? GUILD_STATUS_MAX, max: saved?.max ?? GUILD_STATUS_MAX };
  });
  return [...status, ...bars.filter((b) => !isGuildBar(b))];
}

/** Guilda nova, em branco. */
export function defaultGuild(): GuildSheet {
  return {
    relations: [],
    bars: withGuildBars([]),
    tags: [],
    themes: Array.from({ length: SHEET_THEME_COUNT }, (_, i) => ({
      id: `theme-${i + 1}`,
      name: '',
      tags: [],
      flaw: emptyFlaw(i),
      goal: '',
      goalProgress: 0,
      goalAbandon: 0,
    })),
    researches: Array.from({ length: GUILD_RESEARCH_COUNT }, (_, i) => ({ id: `study-${i + 1}`, text: '', sa: 0, sn: 0 })),
    inventory: [],
    eiros: 0,
    notes: withFixedNotePages([]),
    hierarchy: [],
  };
}

/** Guilda salva com os padrões dos campos ausentes: dados antigos ou incompletos sempre abrem. */
export function normalizeGuild(raw: Partial<GuildSheet> | undefined): GuildSheet {
  const empty = defaultGuild();
  const saved: Partial<GuildSheet> = raw ?? {};
  const themes = empty.themes.map((theme, i) => {
    const old: Partial<GuildTheme> = saved.themes?.[i] ?? {};
    return {
      ...theme,
      ...old,
      tags: old.tags ?? [],
      flaw: old.flaw ?? emptyFlaw(i),
      goal: old.goal ?? '',
      goalProgress: old.goalProgress ?? 0,
      goalAbandon: old.goalAbandon ?? 0,
    };
  });
  const researches = empty.researches.map((r, i) => ({ ...r, ...saved.researches?.[i] }));
  return {
    ...empty,
    ...saved,
    bars: withGuildBars(saved.bars ?? []),
    themes,
    researches,
    notes: withFixedNotePages(saved.notes ?? []),
    hierarchy: saved.hierarchy ?? [],
  };
}

/**
 * A guilda vista como uma ficha comum, para as peças compartilhadas (inventário, anotações,
 * equipados, rolagens): aspectos e defeito com o valor dobrado (defeito sem texto fica de fora),
 * pesquisas no lugar dos estudos. Raça, rótulos e tags mágicas não existem na guilda.
 */
export function guildAsSheet(guild: GuildSheet): CharacterSheet {
  return {
    ...defaultSheet(),
    relations: guild.relations,
    themes: guild.themes.map((t) => ({
      id: t.id,
      name: t.name,
      tags: t.tags.map((a) => ({ id: a.id, text: a.text, level: guildValue(a.level) })),
      flaws: t.flaw.text.trim() ? [{ id: t.flaw.id, text: t.flaw.text, level: guildValue(t.flaw.level) }] : [],
      goal: t.goal,
      goalProgress: t.goalProgress,
      goalAbandon: t.goalAbandon,
    })),
    studies: guild.researches,
    inventory: guild.inventory,
    eiros: guild.eiros,
    notes: guild.notes,
  };
}

/**
 * O caminho de volta de `guildAsSheet`: o que as peças comuns gravam na "ficha" da guilda
 * (inventário, anotações, Eiros, relações e os estudos, que são as pesquisas). Temas, barras e o
 * resto a janela da guilda grava direto; campos de personagem (raça, rótulos) não existem nela.
 */
export function guildFieldsOf(patch: Partial<CharacterSheet>): Partial<GuildSheet> {
  return {
    ...(patch.inventory && { inventory: patch.inventory }),
    ...(patch.notes && { notes: patch.notes }),
    ...(patch.eiros !== undefined && { eiros: patch.eiros }),
    ...(patch.relations && { relations: patch.relations }),
    ...(patch.studies && { researches: patch.studies }),
  };
}

/** Imagens da guilda: a dela, as personalizadas do inventário e as dos cards de imagem da hierarquia. */
export function guildBlobIds(guild: GuildSheet): string[] {
  return [
    ...(guild.blobId ? [guild.blobId] : []),
    ...guild.inventory.flatMap((i) => (i.blobId ? [i.blobId] : [])),
    ...guild.hierarchy.flatMap((r) => r.members.flatMap((m) => (!m.entryId && m.blobId ? [m.blobId] : []))),
  ];
}
