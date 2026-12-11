import { MAX_NOTE_PAGES, NotePage, TableState, normalizeSheet } from '../../../core/models/table-session.model';
import { findDrop, isDocumentDrop, removeDrop } from './drops';

/**
 * Documentos da Lore largados no mapa (`DroppedItem` com `kind: 'document'`): pegar um deles dá ao
 * personagem uma página nova nas Anotações e tira o documento do mapa. O original continua no
 * mundo (aba Lore).
 *
 * A página chega pronta no payload (id, título e o HTML com as imagens já copiadas para a mesa):
 * o serviço a monta, porque copiar arquivos não cabe num comando puro. Quem pode pegar é conferido
 * antes (tela e servidor).
 */

/** Só personagem tem a aba Anotações (NPC e guilda não pegam documentos). */
export function canHoldDocument(state: TableState, sheetId: string): boolean {
  return state.entries.some((e) => e.id === sheetId && e.kind === 'character');
}

/** O personagem pega o documento: a página entra no fim das Anotações e o documento sai do mapa. */
export function pickUpDocument(state: TableState, p: { dropId: string; sheetId: string; page: NotePage }): TableState {
  const found = findDrop(state.scenes, p.dropId);
  const entry = state.entries.find((e) => e.id === p.sheetId);
  if (!found || !isDocumentDrop(found.drop) || entry?.kind !== 'character') return state;
  const sheet = normalizeSheet(entry.sheet);
  if (sheet.notes.length >= MAX_NOTE_PAGES || sheet.notes.some((n) => n.id === p.page.id)) return state;
  const withPage: TableState = {
    ...state,
    entries: state.entries.map((e) => (e.id === entry.id ? { ...e, sheet: { ...sheet, notes: [...sheet.notes, p.page] } } : e)),
  };
  return removeDrop(withPage, { dropId: p.dropId });
}
