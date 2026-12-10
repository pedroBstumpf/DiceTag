import { SCENE_LAYERS, SceneLayer, StoredLayer, TableState } from '../../../core/models/table-session.model';
import { findPlacement, mapPlacement, mapScene } from './helpers';

/**
 * Camadas Mapa, Tokens e Mestre dos objetos do mapa (tokens, itens no chão e desenhos), em
 * funções puras usadas pela tela e pelo servidor. Tokens é a ausência do campo `layer`: os dados
 * gravados antes das camadas abrem iguais, e voltar para Tokens remove o campo.
 */

// --- Leitura e gravação -----------------------------------------------------------

/** Camada do objeto (sem campo = Tokens). */
export function layerOf(item: { layer?: StoredLayer }): SceneLayer {
  return item.layer ?? 'tokens';
}

/** O objeto na camada `layer` (Tokens = sem o campo `layer`). */
export function withLayer<T extends { layer?: StoredLayer }>(item: T, layer: SceneLayer): T {
  const { layer: _old, ...rest } = item;
  return (layer === 'tokens' ? rest : { ...rest, layer }) as T;
}

/** Os itens separados por camada, na ordem original. */
export function byLayer<T>(items: readonly T[], of: (item: T) => SceneLayer): Record<SceneLayer, T[]> {
  const split = Object.fromEntries(SCENE_LAYERS.map((l) => [l, [] as T[]])) as Record<SceneLayer, T[]>;
  for (const item of items) split[of(item)].push(item);
  return split;
}

// --- Comandos (mestre) ----------------------------------------------------------------

/** Leva o token para a camada `layer` (mesma camada ou token inexistente = mesmo estado). */
export function setTokenLayer(state: TableState, p: { placementId: string; layer: SceneLayer }): TableState {
  const placement = findPlacement(state.scenes, p.placementId);
  if (!placement || layerOf(placement) === p.layer) return state;
  return mapPlacement(state, p.placementId, (t) => withLayer(t, p.layer));
}

/** Leva o item no chão para a camada `layer` (mesma camada ou item inexistente = mesmo estado). */
export function setDropLayer(state: TableState, p: { dropId: string; layer: SceneLayer }): TableState {
  // Sem `findDrop` (drops.ts usa este arquivo: evita import circular)
  const scene = state.scenes.find((sc) => sc.drops?.some((d) => d.id === p.dropId && layerOf(d) !== p.layer));
  if (!scene) return state;
  return mapScene(state, scene.id, (sc) => ({
    ...sc,
    drops: (sc.drops ?? []).map((d) => (d.id === p.dropId ? withLayer(d, p.layer) : d)),
  }));
}
