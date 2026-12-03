import { SoundFolder, TableEntry, TableState } from '../../../core/models/table-session.model';

/**
 * Comandos das pastas da aba Sons: (estado, payload) → novo estado.
 * As pastas formam uma árvore (`parentId`), como no explorador da Lore; os sons apontam
 * para a pasta pelo `folderId`. Pasta ou som sem pasta válida aparece na raiz.
 */

// --- Auxiliares --------------------------------------------------------------

/** `folderId` é `ancestorId` ou fica dentro dela (em qualquer nível). */
export function isSoundFolderInside(folders: readonly SoundFolder[], folderId: string, ancestorId: string): boolean {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const seen = new Set<string>();
  for (let id: string | undefined = folderId; id && !seen.has(id); id = byId.get(id)?.parentId) {
    if (id === ancestorId) return true;
    seen.add(id);
  }
  return false;
}

/** Item com a pasta trocada (null/undefined = raiz: o campo sai, porque `undefined` some no JSON). */
function withParent<T extends SoundFolder>(folder: T, parentId: string | null | undefined): T {
  const { parentId: _old, ...rest } = folder;
  return (parentId ? { ...rest, parentId } : rest) as T;
}

function withFolder(entry: TableEntry, folderId: string | null | undefined): TableEntry {
  const { folderId: _old, ...rest } = entry;
  return folderId ? { ...rest, folderId } : rest;
}

// --- Comandos ----------------------------------------------------------------

export function addSoundFolder(state: TableState, { folder }: { folder: SoundFolder }): TableState {
  return { ...state, soundFolders: [...(state.soundFolders ?? []), folder] };
}

/** Renomeia a pasta (nome vazio é ignorado). */
export function renameSoundFolder(state: TableState, p: { folderId: string; name: string }): TableState {
  const name = p.name.trim();
  if (!name) return state;
  return { ...state, soundFolders: (state.soundFolders ?? []).map((f) => (f.id === p.folderId ? { ...f, name } : f)) };
}

/** Move a pasta para dentro de outra (null = raiz). Recusa ciclos e destinos que não existem. */
export function moveSoundFolder(state: TableState, p: { folderId: string; parentId: string | null }): TableState {
  const folders = state.soundFolders ?? [];
  const folder = folders.find((f) => f.id === p.folderId);
  if (!folder || (folder.parentId ?? null) === p.parentId) return state;
  if (p.parentId && (!folders.some((f) => f.id === p.parentId) || isSoundFolderInside(folders, p.parentId, p.folderId))) return state;
  return { ...state, soundFolders: folders.map((f) => (f === folder ? withParent(f, p.parentId) : f)) };
}

/** Exclui a pasta: as subpastas e os sons dela sobem para a pasta de cima (ou para a raiz). */
export function removeSoundFolder(state: TableState, { folderId }: { folderId: string }): TableState {
  const folders = state.soundFolders ?? [];
  const removed = folders.find((f) => f.id === folderId);
  if (!removed) return state;
  const up = removed.parentId;
  return {
    ...state,
    soundFolders: folders.filter((f) => f !== removed).map((f) => (f.parentId === folderId ? withParent(f, up) : f)),
    entries: state.entries.map((e) => (e.kind === 'sound' && e.folderId === folderId ? withFolder(e, up) : e)),
  };
}

/** Move o som para uma pasta (null = raiz). */
export function moveSoundToFolder(state: TableState, p: { entryId: string; folderId: string | null }): TableState {
  const entry = state.entries.find((e) => e.id === p.entryId);
  if (entry?.kind !== 'sound' || (entry.folderId ?? null) === p.folderId) return state;
  if (p.folderId && !(state.soundFolders ?? []).some((f) => f.id === p.folderId)) return state;
  return { ...state, entries: state.entries.map((e) => (e === entry ? withFolder(e, p.folderId) : e)) };
}
