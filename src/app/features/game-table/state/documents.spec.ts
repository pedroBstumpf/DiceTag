import { MAX_NOTE_PAGES, NotePage, TableState, defaultSheet } from '../../../core/models/table-session.model';
import { canHoldDocument, pickUpDocument } from './documents';
import { pickUpDrop } from './inventory';

function table(notes: NotePage[] = []): TableState {
  return {
    activeSceneId: 's',
    entries: [
      { id: 'ana', kind: 'character', name: 'Ana', createdAt: 0, sheet: { ...defaultSheet(), notes } },
      { id: 'orc', kind: 'npc', name: 'Orc', createdAt: 0 },
    ],
    scenes: [
      {
        id: 's',
        name: 'Cena',
        gridSize: 70,
        showGrid: true,
        tokens: [],
        drops: [
          { id: 'carta', kind: 'document', x: 5, y: 5, item: { id: 'c', itemId: 'doc-1' } },
          { id: 'adaga', x: 9, y: 9, item: { id: 'a', itemId: 'adaga' } },
        ],
      },
    ],
  };
}

const page: NotePage = { id: 'p', title: 'Carta do barão', content: '<p>Venha sozinho.</p><img data-blob-id="copia">' };
const notesOf = (state: TableState) => state.entries.find((e) => e.id === 'ana')!.sheet!.notes;
const dropsOf = (state: TableState) => (state.scenes[0].drops ?? []).map((d) => d.id);

describe('pickUpDocument', () => {
  it('a página entra no fim das Anotações do personagem e o documento sai do mapa', () => {
    const next = pickUpDocument(table(), { dropId: 'carta', sheetId: 'ana', page });
    expect(notesOf(next).at(-1)).toEqual(page);
    // As páginas fixas continuam no topo
    expect(notesOf(next).slice(0, 2).map((n) => n.id)).toEqual(['background', 'journal']);
    expect(dropsOf(next)).toEqual(['adaga']);
  });

  it('item comum, NPC, ficha ou documento inexistente: o estado não muda', () => {
    const state = table();
    expect(pickUpDocument(state, { dropId: 'adaga', sheetId: 'ana', page })).toBe(state);
    expect(pickUpDocument(state, { dropId: 'carta', sheetId: 'orc', page })).toBe(state);
    expect(pickUpDocument(state, { dropId: 'carta', sheetId: 'ninguem', page })).toBe(state);
    expect(pickUpDocument(state, { dropId: 'sumiu', sheetId: 'ana', page })).toBe(state);
  });

  it('página repetida ou caderno cheio: o estado não muda', () => {
    const repeated = table([{ ...page, content: '' }]);
    expect(pickUpDocument(repeated, { dropId: 'carta', sheetId: 'ana', page })).toBe(repeated);
    const full = table(Array.from({ length: MAX_NOTE_PAGES }, (_, i) => ({ id: `n${i}`, title: `P${i}`, content: '' })));
    expect(pickUpDocument(full, { dropId: 'carta', sheetId: 'ana', page })).toBe(full);
  });

  it('documento não vai para o inventário como item', () => {
    const state = table();
    expect(pickUpDrop(state, { dropId: 'carta', sheetId: 'ana', newEntryId: 'n' })).toBe(state);
  });

  it('só personagem guarda documentos', () => {
    expect(canHoldDocument(table(), 'ana')).toBe(true);
    expect(canHoldDocument(table(), 'orc')).toBe(false);
  });
});
