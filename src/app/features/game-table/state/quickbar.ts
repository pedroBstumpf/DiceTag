import {
  FX_KINDS,
  FxKind,
  QUICKBAR_COUNT,
  QUICKBAR_SLOTS,
  Quickbar,
  QuickbarRef,
  TableState,
} from '../../../core/models/table-session.model';
import { inventoryHolder } from './inventory';
import { Viewer, controlsNpc, isGuildMember, ownsCharacter } from './permissions';

/**
 * Quickbars: barras da parte de baixo da mesa que cada conta monta à mão, arrastando objetos da
 * mesa (automações, fichas, Lore, itens da mesa, efeitos, sons). Guardadas no `TableState`, por conta
 * (`quickbars[userId]`): comando `setQuickbar` (a barra inteira, valor final), a regra de quem pode
 * pôr o quê (`canPinToQuickbar`, usada pela tela e pelo servidor) e a parte que cada conta recebe.
 */

// --- Formas ---------------------------------------------------------------------------

/** Barras vazias de uma conta (QUICKBAR_COUNT barras de QUICKBAR_SLOTS espaços). */
export function emptyQuickbars(): Quickbar[] {
  return Array.from({ length: QUICKBAR_COUNT }, () => emptyBar());
}

function emptyBar(): Quickbar {
  return Array.from({ length: QUICKBAR_SLOTS }, () => null);
}

/** Referência com a forma certa (dados salvos estragados viram espaço vazio). */
function validRef(raw: unknown): QuickbarRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const ref = raw as Partial<Record<string, unknown>>;
  if ((ref['kind'] === 'entry' || ref['kind'] === 'lore' || ref['kind'] === 'tableItem') && typeof ref['id'] === 'string' && ref['id']) {
    return { kind: ref['kind'], id: ref['id'] };
  }
  if (ref['kind'] === 'inventory' && typeof ref['sheetId'] === 'string' && ref['sheetId'] && typeof ref['inventoryId'] === 'string' && ref['inventoryId']) {
    return { kind: 'inventory', sheetId: ref['sheetId'], inventoryId: ref['inventoryId'] };
  }
  const fx = ref['fx'] as Partial<Record<string, unknown>> | undefined;
  if (ref['kind'] === 'fx' && fx && typeof fx['color'] === 'string' && FX_KINDS.some((k) => k.id === fx['kind'])) {
    return { kind: 'fx', fx: { kind: fx['kind'] as FxKind, color: fx['color'] } };
  }
  return null;
}

/** Barra com exatamente QUICKBAR_SLOTS espaços (corta o excesso, completa com vazios). */
function fitBar(slots: readonly unknown[] | undefined): Quickbar {
  return Array.from({ length: QUICKBAR_SLOTS }, (_, i) => validRef(slots?.[i]));
}

/** Nomes que, como chave de objeto, mexeriam no protótipo: nunca são id de conta. */
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Quickbars salvas, com a forma corrigida (mesas antigas não têm; formas inválidas não impedem abrir).
 * Os dados vêm de fora (mesa salva ou importada): o resultado é montado com `Object.fromEntries`
 * (só propriedades próprias) e chaves reservadas são descartadas.
 */
export function normalizeQuickbars(raw: unknown): Record<string, Quickbar[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter((pair): pair is [string, unknown[]] => !RESERVED_KEYS.has(pair[0]) && Array.isArray(pair[1]))
    .map(([userId, bars]): [string, Quickbar[]] => [
      userId,
      Array.from({ length: QUICKBAR_COUNT }, (_, i) => fitBar(Array.isArray(bars[i]) ? (bars[i] as unknown[]) : undefined)),
    ]);
  return Object.fromEntries(entries);
}

/** As duas referências apontam para a mesma coisa? */
export function sameRef(a: QuickbarRef | null, b: QuickbarRef | null): boolean {
  if (!a || !b) return a === b;
  if (a.kind === 'fx' || b.kind === 'fx') return a.kind === 'fx' && b.kind === 'fx' && a.fx.kind === b.fx.kind && a.fx.color === b.fx.color;
  if (a.kind === 'inventory' || b.kind === 'inventory') {
    return a.kind === 'inventory' && b.kind === 'inventory' && a.sheetId === b.sheetId && a.inventoryId === b.inventoryId;
  }
  return a.kind === b.kind && a.id === b.id;
}

/** A linha `inventoryId` está no inventário da ficha `sheetId`, como o estado a traz? */
function hasInventoryRow(state: TableState, sheetId: string, inventoryId: string): boolean {
  return !!inventoryHolder(state, sheetId)?.sheet.inventory.some((i) => i.id === inventoryId);
}

function sameBar(a: Quickbar, b: Quickbar): boolean {
  return a.length === b.length && a.every((ref, i) => sameRef(ref, b[i] ?? null));
}

/** Referências de `next` que não estavam em `saved` (o que a conta acabou de pôr na barra). */
export function addedRefs(saved: Quickbar | undefined, next: Quickbar): QuickbarRef[] {
  return next.filter((ref): ref is QuickbarRef => !!ref && !(saved ?? []).some((old) => sameRef(old, ref)));
}

// --- Comando --------------------------------------------------------------------------

/**
 * Comando `setQuickbar`: grava a barra `bar` inteira da conta `userId` (pôr, tirar e reorganizar
 * são um comando só). A primeira barra gravada cria as outras vazias. Igual = mesmo estado.
 */
export function setQuickbar(state: TableState, { userId, bar, slots }: { userId: string; bar: number; slots: Quickbar }): TableState {
  if (!userId || RESERVED_KEYS.has(userId) || !Number.isInteger(bar) || bar < 0 || bar >= QUICKBAR_COUNT) return state;
  const saved = state.quickbars?.[userId];
  const current = saved ?? emptyQuickbars();
  const next = fitBar(slots);
  if (saved && sameBar(current[bar] ?? emptyBar(), next)) return state;
  const bars = current.map((b, i) => (i === bar ? next : b));
  return { ...state, quickbars: { ...state.quickbars, [userId]: bars } };
}

// --- Regras ---------------------------------------------------------------------------

/**
 * A conta pode pôr esta referência na barra? Mestre: tudo. Jogador: só o que ele já vê.
 * `state` é o estado que a conta RECEBE (no servidor, o projetado): fichas e itens da mesa
 * ausentes dele não podem entrar. `loreVisible` diz se um item do mundo está em pasta revelada.
 * - fichas: personagens e NPCs presentes; guilda só de que é membro;
 * - automação: só as do personagem dele ou do NPC que controla;
 * - som: nunca (a aba Sons é do mestre);
 * - item de inventário: o de uma ficha cujo inventário a conta recebe (mesmo se o item não está na Lore);
 * - itens da mesa: os que existem (todos veem); efeitos: sempre.
 */
export function canPinToQuickbar(ref: QuickbarRef, state: TableState, viewer: Viewer, loreVisible: (id: string) => boolean): boolean {
  if (viewer.role === 'gm') return true;
  switch (ref.kind) {
    case 'fx':
      return true;
    case 'tableItem':
      return (state.items ?? []).some((i) => i.id === ref.id);
    case 'lore':
      return loreVisible(ref.id);
    case 'inventory':
      // Item de um inventário que a conta recebe (o dela, ou um que ela pode ver), mesmo fora da Lore
      return hasInventoryRow(state, ref.sheetId, ref.inventoryId);
    case 'entry': {
      const entry = state.entries.find((e) => e.id === ref.id);
      if (!entry) return false;
      switch (entry.kind) {
        case 'character':
        case 'npc':
          return true;
        case 'guild':
          return isGuildMember(entry, viewer);
        case 'automation': {
          const owner = state.entries.find((e) => e.id === entry.ownerEntryId);
          if (owner?.kind === 'character') return ownsCharacter(owner, viewer);
          return owner?.kind === 'npc' && controlsNpc(owner, viewer);
        }
        default:
          return false;
      }
    }
  }
}

/**
 * Quickbars que a conta recebe: só as dela. Com `visible` (projeção do jogador), as fichas e os
 * itens da mesa que ela não recebe mais viram espaço vazio (escondidos ou apagados depois de postos).
 */
export function ownQuickbars(state: TableState, userId: string | undefined, visible?: TableState): Record<string, Quickbar[]> {
  const mine = userId ? state.quickbars?.[userId] : undefined;
  if (!userId || !mine) return {};
  if (!visible) return { [userId]: mine };
  const entries = new Set(visible.entries.map((e) => e.id));
  const items = new Set((visible.items ?? []).map((i) => i.id));
  const keep = (ref: QuickbarRef | null) => {
    if (!ref) return true;
    if (ref.kind === 'entry') return entries.has(ref.id);
    if (ref.kind === 'tableItem') return items.has(ref.id);
    if (ref.kind === 'inventory') return hasInventoryRow(visible, ref.sheetId, ref.inventoryId);
    return true;
  };
  return { [userId]: mine.map((bar) => bar.map((ref) => (keep(ref) ? ref : null))) };
}
