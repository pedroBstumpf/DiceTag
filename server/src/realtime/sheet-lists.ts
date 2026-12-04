import type { z } from 'zod';
import { applyFieldPatch, applyListPatch, type CharacterSheet, type GuildPatch, type GuildSheet, type ListPatch, type SheetPatch } from '../domain';
import type { RuleResult } from './command-rules';
import { GUILD_FIELD_SCHEMAS, SHEET_FIELD_SCHEMAS, type ValidPayload } from './command-schemas';

/**
 * Listas da ficha por item no servidor (issue #77). O `patchSheet`/`patchGuild` pode trazer, além
 * dos campos inteiros, a diferença por item das listas com id (`lists`, `core/utils/sheet-lists.ts`).
 *
 * Antes das regras, o servidor junta cada diferença à lista ATUAL da ficha, confere a lista que
 * resulta com o mesmo esquema estrito da ficha inteira (quantidade máxima, níveis, tamanhos) e troca
 * a diferença pelo valor final no `patch`. Daí em diante tudo segue como um patch por campo comum:
 * as regras do jogador (`sheet-rules.ts`), a aplicação e o que vai ao mestre e a quem enviou —
 * todos recebem os valores finais, já juntados na ordem do servidor.
 */

type SheetPatchInput = ValidPayload<'patchSheet'>;
type GuildPatchInput = ValidPayload<'patchGuild'>;

const INVALID = { ok: false, reason: 'Dados do comando inválidos.' } as const;

/** `patchSheet` com as listas por item já juntadas à ficha `sheet` (valores finais no `patch`). */
export function withSheetLists(sheet: CharacterSheet, p: SheetPatchInput): RuleResult<SheetPatchInput> {
  const { lists, ...rest } = p;
  if (!lists) return { ok: true, payload: p };
  const patch = mergedLists(applyFieldPatch(sheet, p.patch as SheetPatch), lists, SHEET_FIELD_SCHEMAS);
  return patch ? { ok: true, payload: { ...rest, patch: { ...p.patch, ...patch } } } : INVALID;
}

/** `patchGuild` com as listas por item já juntadas à guilda `guild` (valores finais no `patch`). */
export function withGuildLists(guild: GuildSheet, p: GuildPatchInput): RuleResult<GuildPatchInput> {
  const { lists, ...rest } = p;
  if (!lists) return { ok: true, payload: p };
  const patch = mergedLists(applyFieldPatch(guild, p.patch as GuildPatch), lists, GUILD_FIELD_SCHEMAS);
  return patch ? { ok: true, payload: { ...rest, patch: { ...p.patch, ...patch } } } : INVALID;
}

/**
 * Cada lista da diferença juntada à atual e conferida inteira pelo esquema do campo (que também
 * limpa o texto rico das anotações). `null` se alguma passa dos limites.
 */
function mergedLists(current: object, lists: Readonly<Record<string, ListPatch | undefined>>, schemas: Readonly<Record<string, z.ZodType>>): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const [field, diff] of Object.entries(lists)) {
    if (!diff) continue;
    const value = (current as Record<string, unknown>)[field];
    const parsed = schemas[field].safeParse(applyListPatch(Array.isArray(value) ? value : [], diff));
    if (!parsed.success) return null;
    out[field] = parsed.data;
  }
  return out;
}
