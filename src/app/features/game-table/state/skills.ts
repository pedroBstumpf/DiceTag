import { SKILL_SLOT_LEVELS, Skill } from '../../../core/models/skill.model';
import { CharacterTheme, TableState } from '../../../core/models/table-session.model';
import { skillName, slotUnlocked } from '../utils/skills';

/**
 * Comandos da lista de Habilidades da mesa (`TableState.skills`; só o mestre, regra no servidor)
 * e a regra do jogador nos espaços de Habilidade dos Aspectos (`skillSlotsChangeAllowed`, usada
 * pelo servidor em `playerSheetChange`). O nome guardado passa sempre por `skillName` (sem espaços).
 */

// --- Lista da mesa -----------------------------------------------------------

export function addSkill(state: TableState, p: { skill: Skill }): TableState {
  const list = state.skills ?? [];
  if (list.some((s) => s.id === p.skill.id)) return state;
  return { ...state, skills: [...list, { ...p.skill, name: skillName(p.skill.name) }] };
}

/** Altera campos de uma Habilidade (valor final de cada campo; um nível vai com os dois textos). */
export function updateSkill(state: TableState, p: { skillId: string; patch: Partial<Omit<Skill, 'id'>> }): TableState {
  const list = state.skills ?? [];
  if (!list.some((s) => s.id === p.skillId)) return state;
  const patch = p.patch.name === undefined ? p.patch : { ...p.patch, name: skillName(p.patch.name) };
  return { ...state, skills: list.map((s) => (s.id === p.skillId ? { ...s, ...patch } : s)) };
}

/** Tira a Habilidade da lista (as fichas que a usavam deixam de mostrá-la: `aspectSkills`). */
export function removeSkill(state: TableState, p: { skillId: string }): TableState {
  const list = state.skills ?? [];
  if (!list.some((s) => s.id === p.skillId)) return state;
  return { ...state, skills: list.filter((s) => s.id !== p.skillId) };
}

// --- Regra do jogador nos espaços dos Aspectos --------------------------------

/**
 * O jogador pode mudar os espaços de Habilidade dos Aspectos assim? (o mestre não passa por aqui)
 * Só preenche espaço vazio, com o Aspecto no nível que o libera (`SKILL_SLOT_LEVELS`) e com uma
 * Habilidade da lista (`skillIds`); não troca nem tira uma já escolhida. Tirar o Aspecto inteiro
 * é permitido (é tirar o Aspecto). Devolve o motivo da recusa ou null.
 */
export function skillSlotsChangeAllowed(
  before: readonly CharacterTheme[],
  next: readonly CharacterTheme[],
  skillIds: ReadonlySet<string>,
): string | null {
  const old = new Map(before.flatMap((t) => t.tags).map((tag) => [tag.id, tag.skills ?? []]));
  for (const tag of next.flatMap((t) => t.tags)) {
    const was = old.get(tag.id) ?? [];
    const now = tag.skills ?? [];
    for (let slot = 0; slot < Math.max(was.length, now.length); slot++) {
      const prev = was[slot] ?? null;
      const cur = now[slot] ?? null;
      if (prev === cur) continue;
      // Habilidade excluída da lista: o espaço aparece vazio na ficha e conta como vazio aqui
      if (prev && skillIds.has(prev)) return 'Só o mestre troca ou tira uma Habilidade já escolhida.';
      if (cur && !skillIds.has(cur)) return 'Habilidade não encontrada.';
      if (!slotUnlocked(tag.level, slot)) return `Esse espaço só é liberado com o Aspecto no nível ${SKILL_SLOT_LEVELS[slot] ?? '?'}.`;
    }
  }
  return null;
}
