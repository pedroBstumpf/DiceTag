import { Point } from '../../../core/models/geometry.model';
import { SoundZone } from '../../../core/models/table-session.model';

/** Quem "ouve" o som ambiente: a posição de um token e a camada em que ele está. */
export type Listener = Point & { level: number };

/**
 * Ganho de uma área de som para um ponto: 1 no centro, cai em linha reta até 0 na borda
 * (e fora dela). Assim o som entra e sai suave ao cruzar o círculo.
 */
export function zoneGain(zone: SoundZone, p: Point): number {
  if (!(zone.r > 0)) return 0;
  return Math.max(0, 1 - Math.hypot(p.x - zone.cx, p.y - zone.cy) / zone.r);
}

/**
 * Volume de cada som das áreas (id do som → 0 a 1): o maior ganho entre as áreas daquele som e
 * os ouvintes da mesma camada. Arredonda a 2 casas, para quem compara por valor não reagir a cada
 * pixel. Sons com ganho 0 ficam de fora do mapa.
 */
export function zoneVolumes(zones: readonly SoundZone[], listeners: readonly Listener[]): Map<string, number> {
  const volumes = new Map<string, number>();
  for (const zone of zones) {
    const level = zone.level ?? 0;
    for (const listener of listeners) {
      if (listener.level !== level) continue;
      const gain = Math.round(zoneGain(zone, listener) * 100) / 100;
      if (gain > (volumes.get(zone.entryId) ?? 0)) volumes.set(zone.entryId, gain);
    }
  }
  return volumes;
}

/** Mesmos sons com os mesmos volumes (igualdade por valor do `computed`). */
export function sameVolumes(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, v] of a) if (b.get(id) !== v) return false;
  return true;
}
