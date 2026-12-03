import { SoundZone } from '../../../core/models/table-session.model';
import { zoneGain, zoneVolumes } from './sound-zones';

const zone = (id: string, extra: Partial<SoundZone> = {}): SoundZone => ({ id, cx: 0, cy: 0, r: 100, entryId: 'chuva', ...extra });

describe('zoneGain', () => {
  it('1 no centro, 0 na borda e fora, linear no meio', () => {
    expect(zoneGain(zone('z'), { x: 0, y: 0 })).toBe(1);
    expect(zoneGain(zone('z'), { x: 50, y: 0 })).toBeCloseTo(0.5);
    expect(zoneGain(zone('z'), { x: 0, y: 100 })).toBe(0);
    expect(zoneGain(zone('z'), { x: 300, y: 300 })).toBe(0);
  });

  it('raio zero (dado estragado) não divide por zero', () => {
    expect(zoneGain(zone('z', { r: 0 }), { x: 0, y: 0 })).toBe(0);
  });
});

describe('zoneVolumes', () => {
  it('cada som fica com o maior ganho entre as áreas e os ouvintes', () => {
    const zones = [zone('a'), zone('b', { cx: 1000 }), zone('c', { entryId: 'fogo', cx: 40 })];
    const volumes = zoneVolumes(zones, [
      { x: 75, y: 0, level: 0 },
      { x: 1000, y: 10, level: 0 },
    ]);
    expect(volumes.get('chuva')).toBe(0.9);
    expect(volumes.get('fogo')).toBe(0.65);
  });

  it('som sem ouvinte dentro de nenhuma área não aparece', () => {
    expect(zoneVolumes([zone('a')], [{ x: 500, y: 0, level: 0 }]).has('chuva')).toBe(false);
    expect(zoneVolumes([zone('a')], []).size).toBe(0);
  });

  it('ouvinte em outra camada não ouve', () => {
    expect(zoneVolumes([zone('a', { level: 1 })], [{ x: 0, y: 0, level: 0 }]).size).toBe(0);
    expect(zoneVolumes([zone('a', { level: 1 })], [{ x: 0, y: 0, level: 1 }]).get('chuva')).toBe(1);
  });

  it('arredonda a 2 casas (andar um pixel não muda o volume)', () => {
    expect(zoneVolumes([zone('a')], [{ x: 33.3, y: 0, level: 0 }]).get('chuva')).toBe(0.67);
  });
});
