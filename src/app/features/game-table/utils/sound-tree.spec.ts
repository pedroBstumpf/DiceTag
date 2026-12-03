import { SoundFolder, TableEntry } from '../../../core/models/table-session.model';
import { soundTreeRows } from './sound-tree';

const sound = (id: string, folderId?: string): TableEntry => ({ id, kind: 'sound', name: id, createdAt: 0, ...(folderId && { folderId }) });
const folder = (id: string, parentId?: string): SoundFolder => ({ id, name: id, ...(parentId && { parentId }) });
const describeRows = (rows: ReturnType<typeof soundTreeRows>) =>
  rows.map((r) => `${'-'.repeat(r.depth)}${r.kind === 'folder' ? `[${r.folder.id}]` : r.entry.id}`);

describe('soundTreeRows', () => {
  it('pastas primeiro, depois sons, cada grupo por nome', () => {
    const rows = soundTreeRows([folder('Vento'), folder('Batalha')], [sound('zumbido'), sound('chuva')], new Set());
    expect(describeRows(rows)).toEqual(['[Batalha]', '[Vento]', 'chuva', 'zumbido']);
  });

  it('pasta aberta mostra o conteúdo recuado; fechada esconde', () => {
    const folders = [folder('a'), folder('b', 'a')];
    const sounds = [sound('s1', 'a'), sound('s2', 'b')];
    expect(describeRows(soundTreeRows(folders, sounds, new Set()))).toEqual(['[a]']);
    expect(describeRows(soundTreeRows(folders, sounds, new Set(['a'])))).toEqual(['[a]', '-[b]', '-s1']);
    expect(describeRows(soundTreeRows(folders, sounds, new Set(['a', 'b'])))).toEqual(['[a]', '-[b]', '--s2', '-s1']);
  });

  it('som ou pasta com pasta que não existe aparece na raiz', () => {
    const rows = soundTreeRows([folder('b', 'sumiu')], [sound('s1', 'sumiu')], new Set());
    expect(describeRows(rows)).toEqual(['[b]', 's1']);
  });

  it('a linha da pasta lista todos os sons dentro dela, em qualquer nível', () => {
    const rows = soundTreeRows([folder('a'), folder('b', 'a')], [sound('s1', 'a'), sound('s2', 'b'), sound('s3')], new Set());
    const a = rows[0];
    expect(a.kind === 'folder' && [...a.soundIds].sort()).toEqual(['s1', 's2']);
  });

  it('pastas em ciclo (dado estragado) não travam: aparecem na raiz', () => {
    const rows = soundTreeRows([folder('a', 'b'), folder('b', 'a')], [], new Set(['a', 'b']));
    expect(rows.filter((r) => r.depth === 0).length).toBeGreaterThan(0);
  });
});
