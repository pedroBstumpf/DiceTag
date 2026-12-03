import {
  FX_COLORS,
  FX_KINDS,
  FxStyle,
  QuickbarRef,
  TABLE_ENTRY_META,
  TableEntry,
  TableItem,
} from '../../../core/models/table-session.model';
import { WORLD_ITEM_META, WorldItem } from '../../../core/models/world-item.model';
import { equippedWindowId } from '../state/helpers';

/**
 * Espaço da Quickbar pronto para a tela: o que mostrar e o que o clique faz. Função pura: a sessão
 * passa como achar cada objeto (só os que a conta pode ver), e o que não se acha vira espaço vazio.
 */

/** O que o clique faz: usar a ação, abrir uma janela, tocar/parar o som ou armar o efeito. */
export type QuickbarAction =
  | { kind: 'use'; entry: TableEntry }
  | { kind: 'open'; id: string }
  | { kind: 'sound'; entry: TableEntry }
  | { kind: 'fx'; fx: FxStyle; label: string };

/** Espaço com objeto, pronto para desenhar. */
export interface QuickbarItem {
  action: QuickbarAction;
  label: string;
  /** Ícone do Material Symbols. */
  icon: string;
  /** Classe de cor do Tailwind do ícone (efeitos usam `fxColor`). */
  color: string;
  /** Efeito: a cor do elemento (hexadecimal). */
  fxColor?: string;
  /** Arquivo da mesa (ficha, som, automação): para a imagem do token e o "Configurar". */
  entry?: TableEntry;
}

/** Como achar cada objeto (undefined = não existe ou a conta não vê). */
export interface QuickbarSources {
  entry: (id: string) => TableEntry | undefined;
  lore: (id: string) => WorldItem | undefined;
  tableItem: (id: string) => TableItem | undefined;
  /** Nome da linha do inventário (com a personalização da ficha). */
  inventory: (sheetId: string, inventoryId: string) => string | undefined;
}

/** "Bola de fogo · Fogo" (a cor sem nome fica só com a forma). */
export function fxLabel(fx: FxStyle): string {
  const kind = FX_KINDS.find((k) => k.id === fx.kind)?.label ?? 'Efeito';
  const element = FX_COLORS.find((c) => c.color.toLowerCase() === fx.color.toLowerCase())?.label;
  return element ? `${kind} · ${element}` : kind;
}

/** O que o espaço mostra; null = vazio (sem nada, apagado ou fora do alcance da conta). */
export function resolveQuickbarSlot(ref: QuickbarRef | null, sources: QuickbarSources): QuickbarItem | null {
  if (!ref) return null;
  switch (ref.kind) {
    case 'fx': {
      const label = fxLabel(ref.fx);
      const icon = FX_KINDS.find((k) => k.id === ref.fx.kind)?.icon ?? 'auto_awesome';
      return { action: { kind: 'fx', fx: ref.fx, label }, label, icon, color: '', fxColor: ref.fx.color };
    }
    case 'tableItem': {
      const item = sources.tableItem(ref.id);
      return item ? { action: { kind: 'open', id: item.id }, label: item.name || 'Item', icon: 'inventory_2', color: 'text-amber-300' } : null;
    }
    case 'inventory': {
      const name = sources.inventory(ref.sheetId, ref.inventoryId);
      if (name === undefined) return null;
      const action: QuickbarAction = { kind: 'open', id: equippedWindowId(ref.sheetId, ref.inventoryId) };
      return { action, label: name || 'Item', icon: 'backpack', color: 'text-amber-300' };
    }
    case 'lore': {
      const item = sources.lore(ref.id);
      if (!item || item.type === 'folder') return null;
      const meta = WORLD_ITEM_META[item.type];
      return { action: { kind: 'open', id: item.id }, label: item.name || meta.label, icon: meta.icon, color: meta.color };
    }
    case 'entry': {
      const entry = sources.entry(ref.id);
      if (!entry) return null;
      const meta = TABLE_ENTRY_META[entry.kind];
      const base = { label: entry.name || meta.label, icon: entry.icon ?? meta.icon, color: meta.color, entry };
      if (entry.kind === 'automation') return { ...base, action: { kind: 'use', entry } };
      if (entry.kind === 'sound') return { ...base, action: { kind: 'sound', entry } };
      return { ...base, action: { kind: 'open', id: entry.id } };
    }
  }
}
