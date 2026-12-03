import {
  CHALLENGE_MAX_LEVEL,
  CHALLENGE_MIN_LEVEL,
  CHALLENGE_MIN_WIDTH,
  ChallengeBar,
  TableState,
} from '../../../core/models/table-session.model';
import { mapScene } from './helpers';

/**
 * Comandos das Barras de Desafio de uma cena (só o mestre; regra no servidor). Os valores
 * chegam finais (nível, avanço, posição) e passam por `clampChallenge`: a barra nunca fica
 * com nível fora de 4–24, avanço acima do nível ou fora da tela.
 */

/** Limita um número a [min, max] (NaN vira `min`). */
function clamp(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}

/** Barra com nível, avanço, largura e posição dentro dos limites. */
export function clampChallenge(bar: ChallengeBar): ChallengeBar {
  const level = Math.round(clamp(bar.level, CHALLENGE_MIN_LEVEL, CHALLENGE_MAX_LEVEL));
  const width = clamp(bar.width, CHALLENGE_MIN_WIDTH, 1);
  return {
    ...bar,
    level,
    progress: Math.round(clamp(bar.progress, 0, level)),
    width,
    x: clamp(bar.x, 0, 1 - width),
    y: clamp(bar.y, 0, 1),
  };
}

/**
 * É uma Barra de Desafio inteira? (id, título, personagens e os números finitos). Uma barra
 * gravada sem esses campos aparecia como uma faixa vazia, sem losangos e sem controles.
 */
function isChallengeBar(value: unknown): value is ChallengeBar {
  if (!value || typeof value !== 'object') return false;
  const c = value as Partial<Record<keyof ChallengeBar, unknown>>;
  return (
    typeof c.id === 'string' &&
    c.id !== '' &&
    typeof c.title === 'string' &&
    Array.isArray(c.characterIds) &&
    [c.level, c.progress, c.x, c.y, c.width].every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

/** Barras de uma cena gravada: descarta as estragadas e põe as outras nos limites (ao abrir a mesa). */
export function validChallenges(list: readonly ChallengeBar[] | undefined): ChallengeBar[] {
  return Array.isArray(list) ? list.filter(isChallengeBar).map(clampChallenge) : [];
}

/**
 * Avanço depois de clicar no losango `index` (0-based): marca até ele; clicar no último
 * aceso desmarca só ele (como o objetivo da ficha).
 */
export function progressAfterClick(progress: number, index: number): number {
  return index + 1 === progress ? index : index + 1;
}

/** A barra `challengeId` da cena `sceneId`, se existir. */
export function findChallenge(state: TableState, sceneId: string, challengeId: string): ChallengeBar | undefined {
  return state.scenes.find((sc) => sc.id === sceneId)?.challenges?.find((c) => c.id === challengeId);
}

export function addChallenge(state: TableState, p: { sceneId: string; challenge: ChallengeBar }): TableState {
  if (findChallenge(state, p.sceneId, p.challenge.id)) return state;
  return mapScene(state, p.sceneId, (sc) => ({ ...sc, challenges: [...(sc.challenges ?? []), clampChallenge(p.challenge)] }));
}

export function updateChallenge(
  state: TableState,
  p: { sceneId: string; challengeId: string; patch: Partial<Omit<ChallengeBar, 'id'>> },
): TableState {
  if (!findChallenge(state, p.sceneId, p.challengeId)) return state;
  return mapScene(state, p.sceneId, (sc) => ({
    ...sc,
    challenges: (sc.challenges ?? []).map((c) => (c.id === p.challengeId ? clampChallenge({ ...c, ...p.patch }) : c)),
  }));
}

export function removeChallenge(state: TableState, p: { sceneId: string; challengeId: string }): TableState {
  if (!findChallenge(state, p.sceneId, p.challengeId)) return state;
  return mapScene(state, p.sceneId, (sc) => ({ ...sc, challenges: (sc.challenges ?? []).filter((c) => c.id !== p.challengeId) }));
}
