import { SoundFolder, TableEntry } from '../../../core/models/table-session.model';

/** Linha da árvore da aba Sons: uma pasta ou um som, com a profundidade (recuo). */
export type SoundTreeRow =
  | {
      kind: 'folder';
      folder: SoundFolder;
      depth: number;
      open: boolean;
      /** Sons dentro da pasta, em qualquer nível (para mostrar que algo toca lá dentro). */
      soundIds: ReadonlySet<string>;
    }
  | { kind: 'sound'; entry: TableEntry; depth: number };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true });

/**
 * Monta as linhas da aba Sons (função pura): em cada nível, pastas primeiro e depois sons, por nome;
 * o conteúdo só aparece se a pasta estiver em `expanded`. Pasta ou som cuja pasta não existe (ou
 * pastas em ciclo, dado estragado) aparecem na raiz: nada some da lista.
 */
export function soundTreeRows(folders: readonly SoundFolder[], sounds: readonly TableEntry[], expanded: ReadonlySet<string>): SoundTreeRow[] {
  const ids = new Set(folders.map((f) => f.id));
  const childFolders = new Map<string | null, SoundFolder[]>();
  const childSounds = new Map<string | null, TableEntry[]>();
  for (const f of folders) push(childFolders, f.parentId && ids.has(f.parentId) ? f.parentId : null, f);
  for (const s of sounds) push(childSounds, s.folderId && ids.has(s.folderId) ? s.folderId : null, s);

  // Pastas que a raiz não alcança (ciclo) também viram raiz
  const reached = new Set<string>();
  const mark = (id: string | null) => {
    for (const f of childFolders.get(id) ?? []) {
      if (reached.has(f.id)) continue;
      reached.add(f.id);
      mark(f.id);
    }
  };
  mark(null);
  for (const f of folders) {
    if (reached.has(f.id)) continue;
    push(childFolders, null, f);
    reached.add(f.id);
    mark(f.id);
  }

  const soundsInside = (id: string, seen = new Set<string>()): string[] => {
    if (seen.has(id)) return [];
    seen.add(id);
    return [...(childSounds.get(id) ?? []).map((s) => s.id), ...(childFolders.get(id) ?? []).flatMap((f) => soundsInside(f.id, seen))];
  };

  const rows: SoundTreeRow[] = [];
  const shown = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const folder of [...(childFolders.get(parent) ?? [])].sort(byName)) {
      if (shown.has(folder.id)) continue;
      shown.add(folder.id);
      const open = expanded.has(folder.id);
      rows.push({ kind: 'folder', folder, depth, open, soundIds: new Set(soundsInside(folder.id)) });
      if (open) walk(folder.id, depth + 1);
    }
    for (const entry of [...(childSounds.get(parent) ?? [])].sort(byName)) rows.push({ kind: 'sound', entry, depth });
  };
  walk(null, 0);
  return rows;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
