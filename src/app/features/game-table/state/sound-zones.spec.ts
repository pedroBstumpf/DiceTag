import { Scene, SoundZone, TableState } from '../../../core/models/table-session.model';
import { removeEntry } from './entries';
import { addSoundZone, removeSoundZone, updateSoundZone } from './sound-zones';
import { inverseOf } from './undo';

const zone = (id: string, extra: Partial<SoundZone> = {}): SoundZone => ({ id, cx: 100, cy: 100, r: 50, entryId: 'chuva', ...extra });
const scene = (id: string, zones?: SoundZone[]): Scene => ({ id, name: id, gridSize: 70, showGrid: true, ...(zones && { soundZones: zones }) });
const table = (...scenes: Scene[]): TableState => ({
  scenes,
  activeSceneId: scenes[0]?.id ?? null,
  entries: [
    { id: 'chuva', kind: 'sound', name: 'Chuva', createdAt: 0 },
    { id: 'fogo', kind: 'sound', name: 'Fogueira', createdAt: 0 },
  ],
});

describe('comandos: som ambiente', () => {
  it('addSoundZone acrescenta na cena pedida (cena sem áreas também)', () => {
    const before = table(scene('a'), scene('b'));
    const after = addSoundZone(before, { sceneId: 'a', zone: zone('z1') });
    expect(after.scenes[0].soundZones).toEqual([zone('z1')]);
    expect(after.scenes[1]).toBe(before.scenes[1]);
  });

  it('updateSoundZone substitui a área inteira (mover, raio, trocar o som)', () => {
    const before = table(scene('a', [zone('z1'), zone('z2')]));
    const after = updateSoundZone(before, { sceneId: 'a', zone: zone('z1', { cx: 300, r: 80, entryId: 'fogo' }) });
    expect(after.scenes[0].soundZones?.[0]).toEqual(zone('z1', { cx: 300, r: 80, entryId: 'fogo' }));
    expect(after.scenes[0].soundZones?.[1]).toBe(before.scenes[0].soundZones?.[1]);
  });

  it('updateSoundZone de área que não existe não altera', () => {
    const before = table(scene('a', [zone('z1')]));
    expect(updateSoundZone(before, { sceneId: 'a', zone: zone('x') })).toBe(before);
  });

  it('removeSoundZone tira a área; inexistente não altera', () => {
    const before = table(scene('a', [zone('z1'), zone('z2')]));
    expect(removeSoundZone(before, { sceneId: 'a', zoneId: 'z1' }).scenes[0].soundZones?.map((z) => z.id)).toEqual(['z2']);
    expect(removeSoundZone(before, { sceneId: 'a', zoneId: 'x' })).toBe(before);
  });

  it('excluir o som apaga as áreas dele, em todas as cenas (as outras cenas mantêm a referência)', () => {
    const before = table(scene('a', [zone('z1'), zone('z2', { entryId: 'fogo' })]), scene('b', [zone('z3')]), scene('c', [zone('z4', { entryId: 'fogo' })]));
    const after = removeEntry(before, { entryId: 'chuva' });
    expect(after.scenes[0].soundZones?.map((z) => z.id)).toEqual(['z2']);
    expect(after.scenes[1].soundZones).toEqual([]);
    expect(after.scenes[2]).toBe(before.scenes[2]);
  });
});

describe('desfazer: som ambiente', () => {
  it('criar ↔ excluir e alterar volta à área anterior', () => {
    const before = table(scene('a', [zone('z1')]));
    expect(inverseOf(before, { type: 'addSoundZone', payload: { sceneId: 'a', zone: zone('z2') } })).toEqual([
      { type: 'removeSoundZone', payload: { sceneId: 'a', zoneId: 'z2' } },
    ]);
    expect(inverseOf(before, { type: 'removeSoundZone', payload: { sceneId: 'a', zoneId: 'z1' } })).toEqual([
      { type: 'addSoundZone', payload: { sceneId: 'a', zone: zone('z1') } },
    ]);
    expect(inverseOf(before, { type: 'updateSoundZone', payload: { sceneId: 'a', zone: zone('z1', { r: 90 }) } })).toEqual([
      { type: 'updateSoundZone', payload: { sceneId: 'a', zone: zone('z1') } },
    ]);
    expect(inverseOf(before, { type: 'removeSoundZone', payload: { sceneId: 'a', zoneId: 'x' } })).toBeNull();
  });
});
