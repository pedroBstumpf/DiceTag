import { TableEntry, TableItem } from '../../../core/models/table-session.model';
import { WorldItem } from '../../../core/models/world-item.model';
import { QuickbarSources, fxLabel, resolveQuickbarSlot } from './quickbar-slots';

const entries: Record<string, TableEntry> = {
  golpe: { id: 'golpe', kind: 'automation', name: 'Golpe', createdAt: 0, icon: 'swords' },
  orc: { id: 'orc', kind: 'npc', name: 'Orc', createdAt: 0 },
  chuva: { id: 'chuva', kind: 'sound', name: 'Chuva', createdAt: 0 },
};
const lore: Record<string, WorldItem> = {
  carta: { id: 'carta', type: 'document', name: 'Carta', parentId: null, createdAt: 0, updatedAt: 0 },
  pasta: { id: 'pasta', type: 'folder', name: 'Pasta', parentId: null, createdAt: 0, updatedAt: 0 },
};
const items: Record<string, TableItem> = { mapa: { id: 'mapa', name: 'Mapa', createdAt: 0 } };
const sources: QuickbarSources = {
  entry: (id) => entries[id],
  lore: (id) => lore[id],
  tableItem: (id) => items[id],
  inventory: (sheetId, inventoryId) => (sheetId === 'heroi' && inventoryId === 'i1' ? 'Espada do avô' : undefined),
};

describe('resolveQuickbarSlot', () => {
  it('automação usa; som toca; ficha abre', () => {
    expect(resolveQuickbarSlot({ kind: 'entry', id: 'golpe' }, sources)).toMatchObject({ label: 'Golpe', icon: 'swords', action: { kind: 'use' } });
    expect(resolveQuickbarSlot({ kind: 'entry', id: 'chuva' }, sources)).toMatchObject({ icon: 'music_note', action: { kind: 'sound' } });
    expect(resolveQuickbarSlot({ kind: 'entry', id: 'orc' }, sources)).toMatchObject({ icon: 'smart_toy', action: { kind: 'open', id: 'orc' } });
  });

  it('Lore e itens da mesa abrem; pastas não entram', () => {
    expect(resolveQuickbarSlot({ kind: 'lore', id: 'carta' }, sources)).toMatchObject({ icon: 'description', action: { kind: 'open', id: 'carta' } });
    expect(resolveQuickbarSlot({ kind: 'lore', id: 'pasta' }, sources)).toBeNull();
    expect(resolveQuickbarSlot({ kind: 'tableItem', id: 'mapa' }, sources)).toMatchObject({ label: 'Mapa', action: { kind: 'open', id: 'mapa' } });
  });

  it('item do inventário abre a janela dele, com o nome personalizado', () => {
    expect(resolveQuickbarSlot({ kind: 'inventory', sheetId: 'heroi', inventoryId: 'i1' }, sources)).toMatchObject({
      label: 'Espada do avô',
      icon: 'backpack',
      action: { kind: 'open', id: 'equip:heroi:i1' },
    });
    expect(resolveQuickbarSlot({ kind: 'inventory', sheetId: 'heroi', inventoryId: 'sumiu' }, sources)).toBeNull();
  });

  it('o que não existe (ou a conta não vê) fica vazio', () => {
    expect(resolveQuickbarSlot(null, sources)).toBeNull();
    expect(resolveQuickbarSlot({ kind: 'entry', id: 'sumiu' }, sources)).toBeNull();
    expect(resolveQuickbarSlot({ kind: 'lore', id: 'sumiu' }, sources)).toBeNull();
    expect(resolveQuickbarSlot({ kind: 'tableItem', id: 'sumiu' }, sources)).toBeNull();
  });

  it('efeito: forma e elemento no nome, ícone da forma e a cor', () => {
    const slot = resolveQuickbarSlot({ kind: 'fx', fx: { kind: 'fireball', color: '#ff7a1a' } }, sources);
    expect(slot).toMatchObject({ label: 'Bola de fogo · Fogo', fxColor: '#ff7a1a', action: { kind: 'fx', label: 'Bola de fogo · Fogo' } });
    expect(fxLabel({ kind: 'fireball', color: '#123456' })).toBe('Bola de fogo');
  });
});
