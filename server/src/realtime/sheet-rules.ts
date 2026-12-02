import {
  GUILD_STATUS_BARS,
  STATUS_BARS,
  applyFieldPatch,
  applyRace,
  applySheetPatch,
  canEditStatusMax,
  canSeeLoreItem,
  controlsNpc,
  npcSheetOf,
  npcTokenOf,
  raceTraitsOf,
  skillSlotsChangeAllowed,
  withGuildBars,
  withStatusBars,
  type CharacterSheet,
  type CharacterStudy,
  type GuildPatch,
  type GuildRank,
  type GuildSheet,
  type InventoryEntry,
  type RaceChoice,
  type SheetPatch,
  type TokenBar,
  type TokenSettings,
  type WorldItem,
} from '../domain';
import type { RuleContext, RuleResult } from './command-rules';
import type { SheetInput, ValidPayload } from './command-schemas';
import type { WorldView } from './world';

/**
 * Fichas editadas por JOGADORES (o mestre edita tudo e não passa por aqui).
 *
 * A ficha chega inteira (`updateEntry`/`updatePlacement`, ex.: a primeira cópia de um token) ou
 * por campo (`patchSheet`, juntado à gravada antes de conferir). O servidor compara com a gravada
 * e não confia no que só ele ou o mestre definem:
 * - raça: o cliente só escolhe a referência; o servidor aplica a Raça do mundo (`applyRace`, a
 *   mesma função do front) e grava nomes, rótulos, `appliedRaces` e máximos das barras;
 * - SN dos estudos e máximo das barras de status: só o mestre (`canEditStatusMax`); as três
 *   barras de status não podem sumir (voltariam cheias, no padrão);
 * - item novo no inventário: do mundo, só se a conta pode vê-lo (pasta revelada); da mesa, só se existe;
 * - Habilidades nos Aspectos: só preenche espaço vazio, no nível que o libera (3 e 6), com uma Habilidade
 *   da lista da mesa; trocar ou tirar uma escolhida é do mestre (`skillSlotsChangeAllowed`).
 * Os limites de cada campo (níveis, tamanhos) já vêm do esquema (`command-schemas.ts`).
 */

/** Ficha e barras gravadas antes da alteração. */
export interface SheetBefore {
  sheet: CharacterSheet;
  bars: TokenBar[];
}

/** Ficha e/ou barras a gravar (`bars` também quando a troca de raça mudou os máximos). */
export interface SheetChange {
  sheet?: SheetInput;
  bars?: TokenBar[];
}

const RACE_SLOTS = ['race', 'subrace'] as const;
const deny = (reason: string): RuleResult<SheetChange> => ({ ok: false, reason });

export function playerSheetChange(ctx: RuleContext, before: SheetBefore, next: SheetChange): RuleResult<SheetChange> {
  let bars = before.bars;
  let sheet = next.sheet;

  if (next.sheet) {
    const prev = before.sheet;
    const incoming = next.sheet;
    if (studyGoalChanged(prev.studies, incoming.studies ?? [])) return deny('Só o mestre define o SN dos estudos.');
    if (!newItemsAllowed(ctx, prev.inventory, incoming.inventory ?? [])) return deny('Item não encontrado.');
    if (incoming.themes) {
      const skillIds = new Set((ctx.state.skills ?? []).map((s) => s.id));
      const refused = skillSlotsChangeAllowed(prev.themes, incoming.themes as CharacterSheet['themes'], skillIds);
      if (refused) return deny(refused);
    }

    // Raça: vale a gravada; trocar a referência faz o servidor aplicar a Raça do mundo
    let race: SheetInput = {
      race: prev.race,
      subrace: prev.subrace,
      raceRef: prev.raceRef,
      subraceRef: prev.subraceRef,
      appliedRaces: prev.appliedRaces,
    };
    let current: Pick<CharacterSheet, 'labels' | 'appliedRaces'> = { labels: prev.labels, appliedRaces: prev.appliedRaces };
    let raceChanged = false;
    for (const slot of RACE_SLOTS) {
      const field = slot === 'race' ? 'raceRef' : 'subraceRef';
      const wanted = incoming[field]?.id;
      if (wanted === prev[field]?.id) continue;
      const choice = wanted ? raceChoice(ctx.world, wanted) : null;
      if (wanted && !choice) return deny('Raça não encontrada.');
      // Parte da ficha gravada: rótulos digitados no mesmo envio são ignorados (a tela não faz isso)
      const result = applyRace(current, bars, slot, choice);
      race = { ...race, ...result.sheet };
      current = { labels: result.sheet.labels ?? current.labels, appliedRaces: result.sheet.appliedRaces };
      bars = result.bars;
      raceChanged = true;
    }
    sheet = { ...incoming, ...race, labels: raceChanged ? current.labels : (incoming.labels ?? prev.labels) };
  }

  if (next.bars) {
    if (!STATUS_BARS.every((s) => next.bars!.some((b) => b.id === s.id))) return deny('As barras de status não podem ser removidas.');
    if (!canEditStatusMax(ctx.viewer) && statusMaxChanged(bars, next.bars)) return deny('Só o mestre altera o máximo das barras de status.');
    bars = next.bars;
  }
  return { ok: true, payload: { ...(sheet && { sheet }), ...(bars !== before.bars && { bars }) } };
}

/** Campos que a troca de raça reescreve (vão juntos no patch final, para todos verem a mesma ficha). */
const RACE_FIELDS = ['race', 'subrace', 'raceRef', 'subraceRef', 'appliedRaces', 'labels'] as const;

/** Pedido de alteração por campo (`patchSheet`), como chega do cliente (já validado). */
type SheetPatchInput = ValidPayload<'patchSheet'>;

/**
 * Ficha por campo (`patchSheet`) de um JOGADOR: junta o patch à ficha gravada, passa pelas mesmas
 * regras da ficha inteira (`playerSheetChange`) e devolve só os campos pedidos, com os valores
 * conferidos. Trocar a raça leva junto tudo o que a raça reescreve (nome, rótulos, o que ela
 * aplicou) e, se mudou o máximo das barras de status, as barras. `bars` do cliente é ignorado.
 */
export function playerSheetPatch(ctx: RuleContext, before: SheetBefore, p: SheetPatchInput): RuleResult<SheetPatchInput> {
  const merged = applySheetPatch(before.sheet, p.patch as SheetPatch);
  const change = playerSheetChange(ctx, before, { sheet: merged });
  if (!change.ok) return change;
  const sheet = change.payload.sheet as Record<string, unknown>;
  const keys = new Set<string>(Object.keys(p.patch));
  if (keys.has('raceRef') || keys.has('subraceRef')) for (const field of RACE_FIELDS) keys.add(field);
  const patch: Record<string, unknown> = {};
  for (const key of keys) patch[key] = sheet[key] === undefined ? null : sheet[key];
  return {
    ok: true,
    payload: { sheetId: p.sheetId, patch: patch as SheetPatchInput['patch'], ...(change.payload.bars && { bars: change.payload.bars }) },
  };
}

/** Raça do mundo pronta para `applyRace` (null se não existe ou não é uma Raça). */
function raceChoice(world: WorldView, raceId: string): RaceChoice | null {
  const item = world.item(raceId);
  if (item?.type !== 'race') return null;
  return { ref: { id: item.id }, name: item.name, traits: raceTraitsOf(item), statusMods: item.statusMods };
}

/** O SN (sucessos necessários) de algum estudo mudou? Só o mestre o define. */
function studyGoalChanged(before: readonly CharacterStudy[], next: readonly CharacterStudy[]): boolean {
  const sn = new Map(before.map((s) => [s.id, s.sn]));
  return next.some((s) => (sn.get(s.id) ?? 0) !== s.sn);
}

/** Algum máximo das barras de status difere do esperado? */
function statusMaxChanged(expected: readonly TokenBar[], next: readonly TokenBar[]): boolean {
  const want = withStatusBars([...expected]);
  return STATUS_BARS.some((s) => next.find((b) => b.id === s.id)?.max !== want.find((b) => b.id === s.id)?.max);
}

/**
 * Itens que entram no inventário (linha nova ou que trocou de original): do mundo, só os que a
 * conta pode ver na aba Lore; da mesa, só os que existem. Os que já estavam ficam como estão.
 */
function newItemsAllowed(ctx: RuleContext, before: readonly InventoryEntry[], next: readonly InventoryEntry[]): boolean {
  const old = new Map(before.map((i) => [i.id, i]));
  const revealed = new Set(ctx.state.lore?.revealed ?? []);
  const parentOf = (id: string) => ctx.world.parentOf(id);
  return next.every((entry) => {
    const was = old.get(entry.id);
    if (was && was.itemId === entry.itemId && !!was.table === !!entry.table) return true;
    if (entry.table) return (ctx.state.items ?? []).some((i) => i.id === entry.itemId);
    return ctx.world.item(entry.itemId)?.type === 'item' && canSeeLoreItem(revealed, parentOf, entry.itemId, false, ctx.viewer);
  });
}

// --- Guilda ----------------------------------------------------------------------

/** Pedido de alteração da guilda (`patchGuild`), como chega do cliente (já validado). */
type GuildPatchInput = ValidPayload<'patchGuild'>;

/**
 * Guilda por campo (`patchGuild`) de um MEMBRO (o mestre não passa por aqui): junta o patch à
 * guilda gravada e confere o que é do mestre ou poderia vazar:
 * - SN das pesquisas e máximo das cinco barras: só o mestre; as barras não podem sumir;
 * - item novo no inventário: as mesmas regras da ficha (`newItemsAllowed`);
 * - card novo na hierarquia: personagem da mesa ou NPC que a conta já vê (controla ou tem token na
 *   cena aberta) — um NPC escondido entraria na projeção dos membros com nome e imagem.
 */
export function playerGuildPatch(ctx: RuleContext, before: GuildSheet, p: GuildPatchInput): RuleResult<GuildPatchInput> {
  const next = applyFieldPatch(before, p.patch as GuildPatch);
  if (studyGoalChanged(before.researches, next.researches)) return { ok: false, reason: 'Só o mestre define o SN das pesquisas.' };
  if (!GUILD_STATUS_BARS.every((s) => next.bars.some((b) => b.id === s.id))) return { ok: false, reason: 'As barras de status não podem ser removidas.' };
  if (!canEditStatusMax(ctx.viewer) && guildMaxChanged(before.bars, next.bars)) {
    return { ok: false, reason: 'Só o mestre altera o máximo das barras de status.' };
  }
  if (!newItemsAllowed(ctx, before.inventory, next.inventory)) return { ok: false, reason: 'Item não encontrado.' };
  if (!newMembersAllowed(ctx, before.hierarchy, next.hierarchy)) return { ok: false, reason: 'Esse NPC não pode entrar na hierarquia.' };
  return { ok: true, payload: p };
}

/** Algum máximo das cinco barras da guilda mudou? */
function guildMaxChanged(before: readonly TokenBar[], next: readonly TokenBar[]): boolean {
  const want = withGuildBars(before);
  return GUILD_STATUS_BARS.some((s) => next.find((b) => b.id === s.id)?.max !== want.find((b) => b.id === s.id)?.max);
}

/** Fichas novas na hierarquia: personagens da mesa ou NPCs que a conta vê. As que já estavam ficam. */
function newMembersAllowed(ctx: RuleContext, before: readonly GuildRank[], next: readonly GuildRank[]): boolean {
  const old = new Set(before.flatMap((r) => r.members.flatMap((m) => (m.entryId ? [m.entryId] : []))));
  const active = ctx.state.scenes.find((s) => s.id === ctx.state.activeSceneId);
  const onMap = new Set((active?.tokens ?? []).map((t) => t.entryId));
  return next.every((rank) =>
    rank.members.every((m) => {
      if (!m.entryId || old.has(m.entryId)) return true;
      const entry = ctx.state.entries.find((e) => e.id === m.entryId);
      if (entry?.kind === 'character') return true;
      return entry?.kind === 'npc' && (controlsNpc(entry, ctx.viewer) || onMap.has(entry.id));
    }),
  );
}

/** Alteração pedida por quem controla um NPC do bestiário (o resto do item é do mestre). */
export interface ControlledNpcPatch {
  sheet?: SheetInput;
  bars?: TokenBar[];
  tags?: TokenSettings['tags'];
  abilities?: WorldItem['abilities'];
}

/**
 * Item do mundo depois de uma alteração de quem controla o NPC: só vale para um NPC do bestiário
 * que está na mesa sob o controle da conta. Ficha e barras passam pelas mesmas regras do jogador
 * (raça, SN, máximo das barras, itens); nome, imagem, pasta e o resto não mudam por aqui.
 */
export function controlledNpcChange(ctx: RuleContext, npc: WorldItem, patch: ControlledNpcPatch): RuleResult<WorldItem> {
  if (!ctx.state.entries.some((e) => e.worldNpcId === npc.id && controlsNpc(e, ctx.viewer))) return { ok: false, reason: 'Você não controla este NPC.' };
  const token = npcTokenOf(npc);
  const change = playerSheetChange(ctx, { sheet: npcSheetOf(npc), bars: token.bars }, { sheet: patch.sheet, bars: patch.bars });
  if (!change.ok) return change;
  return {
    ok: true,
    payload: {
      ...npc,
      ...(change.payload.sheet && { sheet: change.payload.sheet as CharacterSheet }),
      token: { ...token, ...(change.payload.bars && { bars: change.payload.bars }), ...(patch.tags && { tags: patch.tags }) },
      ...(patch.abilities && { abilities: patch.abilities }),
    },
  };
}
