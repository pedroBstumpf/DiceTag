import { SoundZone, TableState } from '../../../core/models/table-session.model';
import { mapScene } from './helpers';

/**
 * Comandos das áreas de som ambiente de uma cena (círculos ligados a um som da mesa).
 * Excluir o som apaga as áreas dele: isso fica no `removeEntry` (state/entries.ts).
 */

export function addSoundZone(state: TableState, p: { sceneId: string; zone: SoundZone }): TableState {
  return mapScene(state, p.sceneId, (sc) => ({ ...sc, soundZones: [...(sc.soundZones ?? []), p.zone] }));
}

/** Substitui a área inteira (mover, mudar o raio ou trocar o som). */
export function updateSoundZone(state: TableState, p: { sceneId: string; zone: SoundZone }): TableState {
  const scene = state.scenes.find((s) => s.id === p.sceneId);
  if (!scene?.soundZones?.some((z) => z.id === p.zone.id)) return state;
  return mapScene(state, p.sceneId, (sc) => ({ ...sc, soundZones: (sc.soundZones ?? []).map((z) => (z.id === p.zone.id ? p.zone : z)) }));
}

export function removeSoundZone(state: TableState, p: { sceneId: string; zoneId: string }): TableState {
  const scene = state.scenes.find((s) => s.id === p.sceneId);
  if (!scene?.soundZones?.some((z) => z.id === p.zoneId)) return state;
  return mapScene(state, p.sceneId, (sc) => ({ ...sc, soundZones: (sc.soundZones ?? []).filter((z) => z.id !== p.zoneId) }));
}
