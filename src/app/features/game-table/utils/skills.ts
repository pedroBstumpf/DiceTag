import { SKILL_NAME_MAX, SKILL_SLOT_LEVELS, Skill } from '../../../core/models/skill.model';
import type { ThemeTag } from '../../../core/models/table-session.model';

/**
 * Regras de texto e de espaços das Habilidades da mesa (puras; usadas pela tela e pelo servidor).
 *
 * Modificadores ficam escritos dentro dos textos: `@` + operador + número, sempre sobre o Aspecto
 * que tem a Habilidade. Operadores aceitos: soma `+`, subtração `-`/`−`, multiplicação `x`/`×`/`*`
 * e divisão `/`/`÷` (normalizados para `+ - × ÷`). Decimais com vírgula ou ponto. Por enquanto
 * só são lidos e destacados; nenhuma rolagem os aplica.
 */

/** Operação de um modificador sobre o nível do Aspecto. */
export type SkillOp = '+' | '-' | '×' | '÷';

export interface SkillModifier {
  op: SkillOp;
  value: number;
}

/** Pedaço de um texto de Habilidade: texto comum ou um modificador (`text` já normalizado, sem o `@`). */
export interface SkillTextPart {
  text: string;
  mod?: SkillModifier;
}

/** Uma Habilidade do Aspecto, com o nível em que vale (1 = escolhida uma vez; 2 = nos dois espaços). */
export interface AspectSkill {
  skill: Skill;
  level: 1 | 2;
}

// --- Nome ------------------------------------------------------------------

/** Nome de Habilidade: uma palavra só (sem espaços), até `SKILL_NAME_MAX` caracteres. */
export function skillName(raw: string): string {
  return raw.replace(/\s+/g, '').slice(0, SKILL_NAME_MAX);
}

// --- Modificadores -----------------------------------------------------------

/** `@` + operador + número (o `@` não pode vir colado numa letra, como num e-mail). */
const MODIFIER = /(?<![\p{L}\p{N}])@([+\-−x×*/÷])(\d+(?:[.,]\d+)?)/gu;

const OPS: Record<string, SkillOp> = { '+': '+', '-': '-', '−': '-', x: '×', '×': '×', '*': '×', '/': '÷', '÷': '÷' };

/** Texto do modificador para a tela (sem o `@`): `+2`, `-1`, `×1,5`, `÷2`. */
function modifierText(mod: SkillModifier): string {
  return mod.op + String(mod.value).replace('.', ',');
}

/** O texto em pedaços, com os modificadores marcados (para destacar na tela). */
export function skillTextParts(text: string): SkillTextPart[] {
  const parts: SkillTextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(MODIFIER)) {
    const start = match.index;
    if (start > last) parts.push({ text: text.slice(last, start) });
    const mod: SkillModifier = { op: OPS[match[1]], value: Number(match[2].replace(',', '.')) };
    parts.push({ text: modifierText(mod), mod });
    last = start + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Só os modificadores do texto, na ordem em que aparecem. */
export function skillModifiers(text: string): SkillModifier[] {
  return skillTextParts(text).flatMap((p) => (p.mod ? [p.mod] : []));
}

// --- Espaços do Aspecto ------------------------------------------------------

/**
 * Habilidades do Aspecto, já resolvidas na lista da mesa: a mesma nos dois espaços vira uma só,
 * no Nível 2; ids que não existem mais (Habilidade excluída) são ignorados.
 */
export function aspectSkills(tag: Pick<ThemeTag, 'skills'>, skills: readonly Skill[]): AspectSkill[] {
  const ids = (tag.skills ?? []).filter((id): id is string => !!id);
  if (ids.length === 2 && ids[0] === ids[1]) {
    const skill = skills.find((s) => s.id === ids[0]);
    return skill ? [{ skill, level: 2 }] : [];
  }
  return ids.flatMap((id) => {
    const skill = skills.find((s) => s.id === id);
    return skill ? [{ skill, level: 1 as const }] : [];
  });
}

/** O espaço `slot` (0 ou 1) está liberado ao jogador com o Aspecto neste nível? */
export function slotUnlocked(level: number, slot: number): boolean {
  // índice fora de 0–1 = espaço que não existe
  return slot >= 0 && slot < SKILL_SLOT_LEVELS.length && level >= SKILL_SLOT_LEVELS[slot];
}
