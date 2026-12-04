import { GuildSheet } from '../../../core/models/guild.model';
import { CharacterSheet } from '../../../core/models/table-session.model';

/**
 * Listas da ficha por item (issue #77) — funções puras, usadas pelo navegador e pelo servidor.
 *
 * Os campos da ficha que são listas de itens com `id` (temas, estudos, anotações, relações,
 * inventário, hierarquia da guilda) não vão inteiros no comando: vai a diferença por item
 * (`ListPatch`) — itens novos, campos alterados de cada item, removidos e a ordem final. Quem aplica
 * junta com a lista ATUAL, então duas pessoas mexendo em itens diferentes (ou em campos diferentes
 * do mesmo item, como o mestre no nome de um tema e a rolagem no nível de um Aspecto dele) não
 * apagam a alteração uma da outra. Mesmo campo do mesmo item: vale o último.
 *
 * Aplicar a mesma diferença duas vezes dá o mesmo resultado (item novo que já existe é trocado no
 * lugar): a reconexão pode reenviá-la sem duplicar nada.
 */

// --- Tipos -------------------------------------------------------------------

/** Item de lista da ficha: qualquer objeto com `id` (os demais campos, como forem). */
export interface ListItem {
  id: string;
  [field: string]: unknown;
}

/** Alteração de um item que já existe. */
export interface ItemPatch {
  id: string;
  /** Campos alterados, com o valor final (`null` apaga o campo). */
  set?: Record<string, unknown>;
  /** Sublistas alteradas também por item (Aspectos de um tema, membros de um cargo). */
  lists?: Record<string, ListPatch>;
}

/** Diferença de uma lista com ids. Aplicada nesta ordem: removidos, alterados, novos, ordem. */
export interface ListPatch {
  /** Ids que saíram. */
  remove?: string[];
  /** Itens alterados (só o que mudou). Item que não existe mais é ignorado. */
  edit?: ItemPatch[];
  /** Itens novos, inteiros, no fim (ou onde `order` disser). Id que já existe: trocado no lugar. */
  add?: ListItem[];
  /** Ordem final dos ids, só quando a ordem mudou. Itens fora dela (de outra pessoa) ficam no fim. */
  order?: string[];
}

/** Sublistas de cada lista, também por item: `{ themes: { tags: {}, flaws: {} } }`. */
export interface ListShape {
  readonly [field: string]: ListShape;
}

/** Listas da ficha de personagem (e NPC) que vão por item. */
export const SHEET_LISTS = {
  relations: {},
  themes: { tags: {}, flaws: {} },
  studies: {},
  inventory: {},
  notes: {},
} as const satisfies { readonly [K in keyof CharacterSheet]?: ListShape };

/** Listas da guilda que vão por item (o defeito do tema é um só: vai como campo do tema). */
export const GUILD_LISTS = {
  relations: {},
  themes: { tags: {} },
  researches: {},
  inventory: {},
  notes: {},
  hierarchy: { members: {} },
} as const satisfies { readonly [K in keyof GuildSheet]?: ListShape };

/** Diferenças por lista da ficha (`patchSheet.lists`). */
export type SheetLists = { [K in keyof typeof SHEET_LISTS]?: ListPatch };
/** Diferenças por lista da guilda (`patchGuild.lists`). */
export type GuildLists = { [K in keyof typeof GUILD_LISTS]?: ListPatch };

/** Chaves que nunca são gravadas num objeto (trocariam o protótipo dele). */
const UNSAFE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

// --- Diferença -----------------------------------------------------------------

/**
 * Diferença entre duas versões de uma lista. `null` quando não dá para comparar por item (item sem
 * id ou id repetido): aí a lista vai inteira, como antes.
 */
export function diffList(before: readonly unknown[], after: readonly unknown[], shape: ListShape = {}): ListPatch | null {
  const old = byId(before);
  const next = byId(after);
  if (!old || !next) return null;
  const items = after as ListItem[];
  const remove = (before as ListItem[]).filter((i) => !next.has(i.id)).map((i) => i.id);
  const add = items.filter((i) => !old.has(i.id));
  const edit: ItemPatch[] = [];
  for (const item of items) {
    const was = old.get(item.id);
    const change = was && was !== item ? diffItem(was, item, shape) : null;
    if (change) edit.push(change);
  }
  // Ordem: só vai se for diferente de "os que ficaram, na ordem de antes, e os novos no fim"
  const expected = [...(before as ListItem[]).filter((i) => next.has(i.id)), ...add].map((i) => i.id);
  const ids = items.map((i) => i.id);
  return {
    ...(remove.length > 0 && { remove }),
    ...(edit.length > 0 && { edit }),
    ...(add.length > 0 && { add }),
    ...(!sameValue(expected, ids) && { order: ids }),
  };
}

/** Campos que mudaram num item (sublistas da `shape` por item). `null` = nada mudou. */
function diffItem(before: ListItem, after: ListItem, shape: ListShape): ItemPatch | null {
  const was = before as unknown as Record<string, unknown>;
  const now = after as unknown as Record<string, unknown>;
  const set: Record<string, unknown> = {};
  const lists: Record<string, ListPatch> = {};
  for (const key of new Set([...Object.keys(was), ...Object.keys(now)])) {
    if (key === 'id' || sameValue(was[key], now[key])) continue;
    const sub = shapeOf(shape, key);
    const diff = sub && Array.isArray(was[key]) && Array.isArray(now[key]) ? diffList(was[key], now[key], sub) : null;
    if (diff) lists[key] = diff;
    else set[key] = now[key] === undefined ? null : now[key];
  }
  const hasSet = Object.keys(set).length > 0;
  const hasLists = Object.keys(lists).length > 0;
  if (!hasSet && !hasLists) return null;
  return { id: after.id, ...(hasSet && { set }), ...(hasLists && { lists }) };
}

/** A diferença não muda nada? */
export function isEmptyListPatch(patch: ListPatch): boolean {
  return !patch.remove?.length && !patch.edit?.length && !patch.add?.length && !patch.order;
}

/**
 * Separa um patch da tela (listas inteiras) em campos que vão inteiros e listas por item,
 * comparando com o valor atual. Lista sem mudança fica de fora; lista que não dá para comparar por
 * item vai inteira. `lists` ausente = nenhuma lista por item.
 */
export function splitListFields<T extends object>(
  current: T,
  patch: Partial<T>,
  shape: ListShape,
): { fields: Partial<T>; lists?: Record<string, ListPatch> } {
  const now = current as Record<string, unknown>;
  const fields: Record<string, unknown> = {};
  const lists: Record<string, ListPatch> = {};
  for (const [key, value] of Object.entries(patch)) {
    const sub = shapeOf(shape, key);
    const diff = sub && Array.isArray(value) && Array.isArray(now[key]) ? diffList(now[key], value, sub) : null;
    if (!diff) fields[key] = value;
    else if (!isEmptyListPatch(diff)) lists[key] = diff;
  }
  return { fields: fields as Partial<T>, ...(Object.keys(lists).length > 0 && { lists }) };
}

// --- Aplicação -----------------------------------------------------------------

/** A lista com a diferença aplicada (removidos, alterados, novos e a ordem). */
export function applyListPatch<T>(list: readonly T[], patch: ListPatch): T[] {
  const removed = new Set(patch.remove ?? []);
  const edits = new Map((patch.edit ?? []).map((e) => [e.id, e]));
  let next = (list as unknown as ListItem[]).filter((i) => !removed.has(i.id)).map((i) => {
    const edit = edits.get(i.id);
    return edit ? applyItemPatch(i, edit) : i;
  });
  for (const item of patch.add ?? []) {
    const at = next.findIndex((i) => i.id === item.id);
    if (at >= 0) next[at] = item;
    else next.push(item);
  }
  if (patch.order) next = ordered(next, patch.order);
  return next as unknown as T[];
}

/** O item com os campos (`null` apaga) e as sublistas da alteração aplicados. */
export function applyItemPatch<T extends { id: string }>(item: T, patch: ItemPatch): T {
  const set = Object.entries(patch.set ?? {}).filter(([key]) => key !== 'id' && !UNSAFE_KEYS.has(key));
  const removed = new Set(set.filter(([, value]) => value === null).map(([key]) => key));
  const next: Record<string, unknown> = Object.fromEntries(Object.entries(item).filter(([key]) => !removed.has(key)));
  for (const [key, value] of set) if (value !== null && value !== undefined) next[key] = value;
  for (const [key, sub] of Object.entries(patch.lists ?? {})) {
    if (UNSAFE_KEYS.has(key)) continue;
    next[key] = applyListPatch(asList(next[key]), sub);
  }
  return next as T;
}

/** O objeto (ficha ou guilda) com as diferenças de cada lista aplicadas. Sem diferenças: o mesmo objeto. */
export function applyListPatches<T extends object>(target: T, lists: Readonly<Record<string, ListPatch | undefined>> | undefined): T {
  const entries = Object.entries(lists ?? {}).filter((e): e is [string, ListPatch] => !!e[1] && !UNSAFE_KEYS.has(e[0]));
  if (!entries.length) return target;
  const next = { ...target } as Record<string, unknown>;
  for (const [key, patch] of entries) next[key] = applyListPatch(asList(next[key]), patch);
  return next as T;
}

/** Tem alguma diferença de lista? */
export function hasListPatches(lists: Readonly<Record<string, ListPatch | undefined>> | undefined): boolean {
  return Object.values(lists ?? {}).some((p) => !!p);
}

/** Na ordem dada; os ids fora dela (itens que outra pessoa criou) ficam no fim, na ordem em que estavam. */
function ordered(list: readonly ListItem[], order: readonly string[]): ListItem[] {
  const position = new Map(order.map((id, i) => [id, i]));
  const known = list.filter((i) => position.has(i.id)).sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
  return [...known, ...list.filter((i) => !position.has(i.id))];
}

// --- Rajadas -------------------------------------------------------------------

/** Campos inteiros e listas por item de um comando de ficha (`patchSheet`/`patchGuild`). */
export interface FieldsAndLists {
  patch: Record<string, unknown>;
  lists?: Record<string, ListPatch | undefined>;
}

/**
 * Dois comandos de ficha seguidos num só (rajadas de digitação): aplicar o resultado dá o mesmo
 * que aplicar os dois, em ordem. Assim nenhuma página editada no meio da rajada se perde.
 */
export function composeFieldPatches(a: FieldsAndLists, b: FieldsAndLists): { patch: Record<string, unknown>; lists?: Record<string, ListPatch> } {
  const { set, lists } = composeSetAndLists(a.patch, definedLists(a.lists), b.patch, definedLists(b.lists));
  return { patch: set, ...(Object.keys(lists).length > 0 && { lists }) };
}

/** Uma diferença de lista depois da outra, numa só. */
export function composeListPatches(a: ListPatch, b: ListPatch): ListPatch {
  const removedB = new Set(b.remove ?? []);
  const addsA = new Set((a.add ?? []).map((i) => i.id));
  const addsB = new Map((b.add ?? []).map((i) => [i.id, i]));
  const editsA = new Set((a.edit ?? []).map((e) => e.id));
  const editsB = new Map((b.edit ?? []).map((e) => [e.id, e]));

  // Novos: os de `a` que `b` não tirou (com as alterações de `b` já dentro) e depois os de `b`
  const add = [
    ...(a.add ?? []).filter((i) => !removedB.has(i.id)).map((i) => addsB.get(i.id) ?? withEdit(i, editsB.get(i.id))),
    ...(b.add ?? []).filter((i) => !addsA.has(i.id) || removedB.has(i.id)),
  ];
  // Alterados: os de `a` (somados aos de `b`), menos os que `b` tirou ou trocou inteiros
  const edit = [
    ...(a.edit ?? []).filter((e) => !removedB.has(e.id) && !addsB.has(e.id)).map((e) => composeItemPatches(e, editsB.get(e.id))),
    ...(b.edit ?? []).filter((e) => !editsA.has(e.id) && !addsA.has(e.id)),
  ];
  const remove = [...new Set([...(a.remove ?? []), ...(b.remove ?? [])])];
  // Ordem: a de `b` (já conta com tudo o que `a` fez); senão a de `a` sem os tirados, e os novos de
  // `b` ficam fora dela, no fim da lista (depois até dos itens de outra pessoa, como em sequência)
  const order = b.order ?? a.order?.filter((id) => !removedB.has(id));
  return {
    ...(remove.length > 0 && { remove }),
    ...(edit.length > 0 && { edit }),
    ...(add.length > 0 && { add }),
    ...(order && { order }),
  };
}

/** Duas alterações seguidas do mesmo item. */
function composeItemPatches(a: ItemPatch, b: ItemPatch | undefined): ItemPatch {
  if (!b) return a;
  const { set, lists } = composeSetAndLists(a.set ?? {}, a.lists ?? {}, b.set ?? {}, b.lists ?? {});
  return { id: a.id, ...(Object.keys(set).length > 0 && { set }), ...(Object.keys(lists).length > 0 && { lists }) };
}

/**
 * Junta campos inteiros e listas por item de duas alterações seguidas: campo inteiro de `b` vence
 * tudo o que `a` fez nele; lista por item de `b` sobre um campo inteiro de `a` entra nesse valor.
 */
function composeSetAndLists(
  aSet: Readonly<Record<string, unknown>>,
  aLists: Readonly<Record<string, ListPatch>>,
  bSet: Readonly<Record<string, unknown>>,
  bLists: Readonly<Record<string, ListPatch>>,
): { set: Record<string, unknown>; lists: Record<string, ListPatch> } {
  const set: Record<string, unknown> = { ...aSet, ...bSet };
  const lists = Object.fromEntries(Object.entries(aLists).filter(([key]) => !(key in bSet)));
  for (const [key, patch] of Object.entries(bLists)) {
    if (key in set) set[key] = applyListPatch(asList(set[key]), patch);
    else lists[key] = key in lists ? composeListPatches(lists[key], patch) : patch;
  }
  return { set, lists };
}

/** O item novo com a alteração seguinte já aplicada. */
function withEdit(item: ListItem, edit: ItemPatch | undefined): ListItem {
  return edit ? applyItemPatch(item, edit) : item;
}

// --- Auxiliares ------------------------------------------------------------------

/** Os itens por id; `null` se algum não tem id ou o id se repete. */
function byId(list: readonly unknown[]): Map<string, ListItem> | null {
  const map = new Map<string, ListItem>();
  for (const item of list) {
    const id = item && typeof item === 'object' ? (item as Partial<ListItem>).id : undefined;
    if (typeof id !== 'string' || map.has(id)) return null;
    map.set(id, item as ListItem);
  }
  return map;
}

/** Sublistas do campo `key` (ausente = o campo não é lista por item). */
function shapeOf(shape: ListShape, key: string): ListShape | undefined {
  return Object.prototype.hasOwnProperty.call(shape, key) ? shape[key] : undefined;
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function definedLists(lists: Readonly<Record<string, ListPatch | undefined>> | undefined): Record<string, ListPatch> {
  return Object.fromEntries(Object.entries(lists ?? {}).filter((e): e is [string, ListPatch] => !!e[1]));
}

/** Mesmo valor (JSON: objetos, listas e primitivos), campo ausente = `undefined`. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const other = b as unknown[];
    return a.length === other.length && a.every((x, i) => sameValue(x, other[i]));
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => sameValue(x[k], y[k]));
}
