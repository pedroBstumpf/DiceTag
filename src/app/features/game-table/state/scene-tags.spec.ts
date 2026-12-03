import { Scene, SceneTag, TableState } from '../../../core/models/table-session.model';
import { addSceneTag, clampSceneTag, removeSceneTag, updateSceneTag } from './scene-tags';

const tag = (id: string, extra: Partial<SceneTag> = {}): SceneTag => ({ id, name: 'Escuridão', level: 2, ...extra });
const scene = (id: string, tags?: SceneTag[]): Scene => ({ id, name: id, gridSize: 70, showGrid: true, ...(tags && { sceneTags: tags }) });
const table = (...scenes: Scene[]): TableState => ({ scenes, activeSceneId: scenes[0]?.id ?? null, entries: [] });

describe('comandos: Rótulos de Cena', () => {
  it('clampSceneTag mantém o nível inteiro entre 1 e 12 e apara o nome', () => {
    expect(clampSceneTag(tag('r', { level: 0 })).level).toBe(1);
    expect(clampSceneTag(tag('r', { level: 13 })).level).toBe(12);
    expect(clampSceneTag(tag('r', { level: 4.6 })).level).toBe(5);
    expect(clampSceneTag(tag('r', { level: Number.NaN })).level).toBe(1);
    expect(clampSceneTag(tag('r', { name: '  Chuva  ' })).name).toBe('Chuva');
  });

  it('addSceneTag acrescenta na cena pedida (cena sem rótulos também); id repetido não altera', () => {
    const before = table(scene('a'), scene('b'));
    const after = addSceneTag(before, { sceneId: 'a', tag: tag('r1', { level: 20 }) });
    expect(after.scenes[0].sceneTags).toEqual([tag('r1', { level: 12 })]);
    expect(after.scenes[1]).toBe(before.scenes[1]);
    expect(addSceneTag(after, { sceneId: 'a', tag: tag('r1') })).toBe(after);
  });

  it('updateSceneTag muda só os campos enviados, nos limites; inexistente não altera', () => {
    const before = table(scene('a', [tag('r1'), tag('r2')]));
    const after = updateSceneTag(before, { sceneId: 'a', tagId: 'r1', patch: { level: 99 } });
    expect(after.scenes[0].sceneTags?.[0]).toEqual(tag('r1', { level: 12 }));
    expect(after.scenes[0].sceneTags?.[1]).toBe(before.scenes[0].sceneTags?.[1]);
    expect(updateSceneTag(before, { sceneId: 'a', tagId: 'x', patch: { name: 'Nada' } })).toBe(before);
  });

  it('removeSceneTag tira o rótulo; inexistente não altera', () => {
    const before = table(scene('a', [tag('r1'), tag('r2')]));
    expect(removeSceneTag(before, { sceneId: 'a', tagId: 'r1' }).scenes[0].sceneTags?.map((t) => t.id)).toEqual(['r2']);
    expect(removeSceneTag(before, { sceneId: 'a', tagId: 'x' })).toBe(before);
  });
});
