import { SoundFolder, TableEntry, TableState } from '../../../core/models/table-session.model';
import {
  addSoundFolder,
  isSoundFolderInside,
  moveSoundFolder,
  moveSoundToFolder,
  removeSoundFolder,
  renameSoundFolder,
} from './sound-folders';

const sound = (id: string, folderId?: string): TableEntry => ({ id, kind: 'sound', name: id, createdAt: 0, ...(folderId && { folderId }) });
const folder = (id: string, parentId?: string): SoundFolder => ({ id, name: id, ...(parentId && { parentId }) });
const table = (folders: SoundFolder[], entries: TableEntry[] = []): TableState => ({
  scenes: [],
  activeSceneId: null,
  entries,
  soundFolders: folders,
});

describe('comandos: pastas de sons', () => {
  it('addSoundFolder acrescenta (mesa sem pastas também)', () => {
    const s = addSoundFolder({ scenes: [], activeSceneId: null, entries: [] }, { folder: folder('a') });
    expect(s.soundFolders).toEqual([folder('a')]);
  });

  it('renameSoundFolder troca o nome; vazio não altera', () => {
    const before = table([folder('a')]);
    expect(renameSoundFolder(before, { folderId: 'a', name: '  Batalha ' }).soundFolders?.[0].name).toBe('Batalha');
    expect(renameSoundFolder(before, { folderId: 'a', name: '   ' })).toBe(before);
  });

  it('moveSoundFolder põe dentro de outra pasta e volta para a raiz', () => {
    const inside = moveSoundFolder(table([folder('a'), folder('b')]), { folderId: 'b', parentId: 'a' });
    expect(inside.soundFolders?.[1]).toEqual(folder('b', 'a'));
    expect(moveSoundFolder(inside, { folderId: 'b', parentId: null }).soundFolders?.[1]).toEqual(folder('b'));
  });

  it('moveSoundFolder recusa ciclo (para si mesma ou para dentro de uma descendente)', () => {
    const before = table([folder('a'), folder('b', 'a'), folder('c', 'b')]);
    expect(moveSoundFolder(before, { folderId: 'a', parentId: 'a' })).toBe(before);
    expect(moveSoundFolder(before, { folderId: 'a', parentId: 'c' })).toBe(before);
  });

  it('moveSoundFolder com pasta de destino inexistente ou sem mudança não altera', () => {
    const before = table([folder('a'), folder('b', 'a')]);
    expect(moveSoundFolder(before, { folderId: 'b', parentId: 'x' })).toBe(before);
    expect(moveSoundFolder(before, { folderId: 'b', parentId: 'a' })).toBe(before);
    expect(moveSoundFolder(before, { folderId: 'x', parentId: null })).toBe(before);
  });

  it('removeSoundFolder sobe subpastas e sons para a pasta de cima', () => {
    const before = table([folder('a'), folder('b', 'a'), folder('c', 'b')], [sound('s1', 'b'), sound('s2', 'c'), sound('s3')]);
    const after = removeSoundFolder(before, { folderId: 'b' });
    expect(after.soundFolders).toEqual([folder('a'), folder('c', 'a')]);
    expect(after.entries.map((e) => e.folderId)).toEqual(['a', 'c', undefined]);
    expect(after.entries[2]).toBe(before.entries[2]);
  });

  it('removeSoundFolder da raiz deixa o conteúdo na raiz (sem o campo)', () => {
    const after = removeSoundFolder(table([folder('a'), folder('b', 'a')], [sound('s1', 'a')]), { folderId: 'a' });
    expect(after.soundFolders).toEqual([folder('b')]);
    expect('folderId' in after.entries[0]).toBe(false);
  });

  it('moveSoundToFolder põe o som na pasta e tira (null = raiz)', () => {
    const before = table([folder('a')], [sound('s1')]);
    const inside = moveSoundToFolder(before, { entryId: 's1', folderId: 'a' });
    expect(inside.entries[0].folderId).toBe('a');
    const back = moveSoundToFolder(inside, { entryId: 's1', folderId: null });
    expect('folderId' in back.entries[0]).toBe(false);
  });

  it('moveSoundToFolder ignora pasta inexistente, arquivo que não é som e valor igual', () => {
    const before = table([folder('a')], [sound('s1', 'a'), { id: 'p', kind: 'character', name: 'p', createdAt: 0 }]);
    expect(moveSoundToFolder(before, { entryId: 's1', folderId: 'x' })).toBe(before);
    expect(moveSoundToFolder(before, { entryId: 'p', folderId: 'a' })).toBe(before);
    expect(moveSoundToFolder(before, { entryId: 's1', folderId: 'a' })).toBe(before);
  });

  it('isSoundFolderInside segue a cadeia de pastas de cima', () => {
    const folders = [folder('a'), folder('b', 'a'), folder('c', 'b'), folder('d')];
    expect(isSoundFolderInside(folders, 'c', 'a')).toBe(true);
    expect(isSoundFolderInside(folders, 'a', 'a')).toBe(true);
    expect(isSoundFolderInside(folders, 'd', 'a')).toBe(false);
    expect(isSoundFolderInside(folders, 'a', 'c')).toBe(false);
  });
});
