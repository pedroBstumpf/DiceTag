import { DroppedItem, MAX_TOKEN_SIZE, MIN_TOKEN_SIZE, Scene, SceneLayer, TableState } from '../../../core/models/table-session.model';
import { mapScene, moveInList } from './helpers';
import { withLayer } from './layers';

/**
 * Itens largados no mapa ("drops"): comandos puros para largar, mover, alterar e tirar.
 * Largar do inventário e pegar do chão são comandos únicos, em `state/inventory.ts`.
 */

/** O que está no chão é um documento da Lore (e não um item)? */
export function isDocumentDrop(drop: DroppedItem): boolean {
  return drop.kind === 'document';
}

/** Item largado (em qualquer das cenas). */
export function findDrop(scenes: readonly Scene[], dropId: string): { scene: Scene; drop: DroppedItem } | undefined {
  for (const scene of scenes) {
    const drop = scene.drops?.find((d) => d.id === dropId);
    if (drop) return { scene, drop };
  }
  return undefined;
}

/** Aplica `fn` ao item `dropId` (só a cena que o contém muda de referência). */
function mapDrop(state: TableState, dropId: string, fn: (drop: DroppedItem) => DroppedItem): TableState {
  const found = findDrop(state.scenes, dropId);
  if (!found) return state;
  return mapScene(state, found.scene.id, (sc) => ({ ...sc, drops: (sc.drops ?? []).map((d) => (d.id === dropId ? fn(d) : d)) }));
}

/**
 * Cópia exata de um item no chão (Ctrl+C / Ctrl+V): o item, a quantidade, o tamanho e a cor, com
 * outros ids, posição, andar e camada. `blobId` = a cópia da imagem personalizada (ausente = sem ela).
 * Objeto novo em profundidade: alterar a cópia não mexe no original.
 */
export function copyDrop(
  source: DroppedItem,
  at: { id: string; itemEntryId: string; x: number; y: number; level: number; layer?: SceneLayer; blobId?: string },
): DroppedItem {
  const { level: _level, item, ...copy } = structuredClone(source);
  const { blobId: _blobId, ...unit } = item;
  const drop: DroppedItem = {
    ...copy,
    id: at.id,
    x: at.x,
    y: at.y,
    ...(at.level > 0 && { level: at.level }),
    item: { ...unit, id: at.itemEntryId, ...(at.blobId && { blobId: at.blobId }) },
  };
  return withLayer(drop, at.layer ?? 'tokens');
}

/** Larga um item (já montado: id, posição, camada e a unidade do item) na cena. */
export function addDrop(state: TableState, p: { sceneId: string; drop: DroppedItem }): TableState {
  return mapScene(state, p.sceneId, (sc) => ({ ...sc, drops: [...(sc.drops ?? []), p.drop] }));
}

export function moveDrop(state: TableState, p: { dropId: string; x: number; y: number }): TableState {
  return mapDrop(state, p.dropId, (d) => ({ ...d, x: p.x, y: p.y }));
}

/** Mestre: quantidade da pilha no chão (mínimo 1; ausente = 1). */
export function setDropQuantity(state: TableState, p: { dropId: string; quantity: number }): TableState {
  const quantity = Math.max(1, Math.round(p.quantity));
  return mapDrop(state, p.dropId, (d) => {
    const { quantity: _old, ...item } = d.item;
    return { ...d, item: quantity === 1 ? item : { ...item, quantity } };
  });
}

/** Mestre: tamanho (em quadrados, dentro dos limites dos tokens) e cor da borda do item no mapa. */
export function updateDrop(state: TableState, p: { dropId: string; patch: Partial<Pick<DroppedItem, 'size' | 'color'>> }): TableState {
  const patch = { ...p.patch };
  if (patch.size !== undefined) patch.size = Math.min(MAX_TOKEN_SIZE, Math.max(MIN_TOKEN_SIZE, patch.size));
  return mapDrop(state, p.dropId, (d) => ({ ...d, ...patch }));
}

/** Posição do item na lista da cena (ordem de desenho: o último fica por cima), com o índice final. */
export function setDropOrder(state: TableState, p: { dropId: string; index: number }): TableState {
  const found = findDrop(state.scenes, p.dropId);
  const list = found?.scene.drops;
  if (!found || !list) return state;
  const drops = moveInList(list, p.dropId, p.index);
  return drops === list ? state : mapScene(state, found.scene.id, (sc) => ({ ...sc, drops }));
}

/** Tira o item do mapa (pego por alguém ou removido pelo mestre). */
export function removeDrop(state: TableState, { dropId }: { dropId: string }): TableState {
  const found = findDrop(state.scenes, dropId);
  if (!found) return state;
  return mapScene(state, found.scene.id, (sc) => ({ ...sc, drops: (sc.drops ?? []).filter((d) => d.id !== dropId) }));
}
