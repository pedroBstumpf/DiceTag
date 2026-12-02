/**
 * Habilidades da mesa: cards que o mestre mantém numa lista única por mesa (`TableState.skills`)
 * e que os Aspectos das fichas (personagem e NPC) recebem em dois espaços (`ThemeTag.skills`),
 * liberados ao jogador nos níveis `SKILL_SLOT_LEVELS` do Aspecto.
 *
 * Os modificadores ficam escritos dentro dos textos (`@+2`, `@x2`, `@/2`…), sempre sobre o Aspecto
 * que tem a Habilidade; por enquanto não entram na conta das rolagens (ver `utils/skills.ts`).
 */

/** Textos de um nível da Habilidade. */
export interface SkillText {
  /** O que a Habilidade faz (com os modificadores escritos dentro). */
  effect: string;
  /** Contra Efeito: o que acontece numa Falha ou Falha Crítica usando a Habilidade. */
  counter: string;
}

/** Card de uma Habilidade da mesa. */
export interface Skill {
  id: string;
  /** Uma palavra só (sem espaços; ver `skillName`). */
  name: string;
  /** Escolhida uma vez no Aspecto. */
  level1: SkillText;
  /** Escolhida nos dois espaços do mesmo Aspecto. */
  level2: SkillText;
}

/** Nível do Aspecto que libera ao jogador cada espaço de Habilidade (índice 0 e 1). */
export const SKILL_SLOT_LEVELS = [3, 6] as const;
/** Tamanho máximo do nome. */
export const SKILL_NAME_MAX = 40;
/** Tamanho máximo de cada texto (Efeito, Contra Efeito). */
export const SKILL_TEXT_MAX = 4000;
/** Habilidades por mesa. */
export const MAX_SKILLS = 200;

/** Textos vazios de um nível. */
export const EMPTY_SKILL_TEXT: SkillText = { effect: '', counter: '' };
