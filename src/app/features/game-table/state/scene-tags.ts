import {
  SCENE_TAG_MAX_LEVEL,
  SCENE_TAG_MIN_LEVEL,
  SCENE_TAG_NAME_MAX,
  SceneTag,
  TableState,
} from '../../../core/models/table-session.model';
import { mapScene } from './helpers';

/**
 * Comandos dos Rótulos de Cena (`Scene.sceneTags`; só o mestre, regra no servidor). Os valores
 * chegam finais e passam por `clampSceneTag`: o nível fica sempre inteiro entre 1 e 12 e o nome,
 * sem espaços nas pontas e no tamanho máximo.
 */

// --- Limites -------------------------------------------------------------------

/** Rótulo com nível inteiro em 1–12 e nome aparado (nível inválido vira 1). */
export function clampSceneTag(tag: SceneTag): SceneTag {
  const level = Number.isFinite(tag.level) ? Math.round(tag.level) : SCENE_TAG_MIN_LEVEL;
  return {
    ...tag,
    name: tag.name.trim().slice(0, SCENE_TAG_NAME_MAX),
    level: Math.min(SCENE_TAG_MAX_LEVEL, Math.max(SCENE_TAG_MIN_LEVEL, level)),
  };
}

/** O rótulo `tagId` da cena `sceneId`, se existir. */
export function findSceneTag(state: TableState, sceneId: string, tagId: string): SceneTag | undefined {
  return state.scenes.find((sc) => sc.id === sceneId)?.sceneTags?.find((t) => t.id === tagId);
}

// --- Comandos ------------------------------------------------------------------

export function addSceneTag(state: TableState, p: { sceneId: string; tag: SceneTag }): TableState {
  if (findSceneTag(state, p.sceneId, p.tag.id)) return state;
  return mapScene(state, p.sceneId, (sc) => ({ ...sc, sceneTags: [...(sc.sceneTags ?? []), clampSceneTag(p.tag)] }));
}

/** Altera nome e/ou nível (valor final de cada campo). */
export function updateSceneTag(
  state: TableState,
  p: { sceneId: string; tagId: string; patch: Partial<Omit<SceneTag, 'id'>> },
): TableState {
  if (!findSceneTag(state, p.sceneId, p.tagId)) return state;
  return mapScene(state, p.sceneId, (sc) => ({
    ...sc,
    sceneTags: (sc.sceneTags ?? []).map((t) => (t.id === p.tagId ? clampSceneTag({ ...t, ...p.patch }) : t)),
  }));
}

export function removeSceneTag(state: TableState, p: { sceneId: string; tagId: string }): TableState {
  if (!findSceneTag(state, p.sceneId, p.tagId)) return state;
  return mapScene(state, p.sceneId, (sc) => ({ ...sc, sceneTags: (sc.sceneTags ?? []).filter((t) => t.id !== p.tagId) }));
}
