import { GUILD_LISTS, ItemPatch, ListPatch, ListShape, SHEET_LISTS, applyListPatch, diffList, sameValue } from './sheet-lists';

/**
 * Desfazer e refazer na ficha (Ctrl+Z / Ctrl+Y, issue #93) — funções puras, sem Angular.
 *
 * Cada alteração que a pessoa faz numa ficha vira um PASSO: a parte da ficha (`target`) e os
 * valores de antes e de depois só dos campos que mudaram. Desfazer grava os valores de antes por
 * cima da ficha ATUAL, mas só nos itens e campos daquele passo: nas listas com id a volta é por
 * item (`sheet-lists.ts`), então o que outra pessoa mudou depois (outro item, outro campo do mesmo
 * item) fica. Refazer é o mesmo no sentido contrário. Quem grava é o caminho de sempre (na mesa
 * online, com as regras do servidor).
 *
 * Digitação seguida no mesmo campo (ou cliques seguidos no mesmo nível) vira um passo só
 * (`stepKey`, a menos de `SHEET_UNDO_MERGE_MS` um do outro): desfazer volta ao começo.
 */

// --- Tipos -------------------------------------------------------------------

/**
 * Parte da ficha que um passo alterou (cada uma é lida e gravada de um jeito):
 * campos da ficha, barras e etiquetas do token, nome, campos da guilda, membros da guilda.
 */
export type SheetTarget = 'sheet' | 'status' | 'name' | 'guild' | 'members';

/** Uma alteração desfazível: os valores de antes e de depois dos campos que mudaram. */
export interface SheetStep {
  target: SheetTarget;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  /** Mesma chave, pouco depois = continuação do mesmo gesto (digitar no mesmo campo). */
  key: string | null;
  at: number;
  /** Passos do mesmo gesto em partes diferentes (escolher a raça muda a ficha e as barras) voltam juntos. */
  group?: number;
}

/** Pilhas de uma ficha: o que dá para desfazer e o que dá para refazer. */
export interface SheetStacks {
  done: SheetStep[];
  undone: SheetStep[];
}

export const EMPTY_SHEET_STACKS: SheetStacks = { done: [], undone: [] };
/** Passos guardados por ficha (o mais antigo sai). */
export const SHEET_UNDO_LIMIT = 100;
/** Alterações com a mesma chave a menos disto uma da outra são o mesmo gesto. */
export const SHEET_UNDO_MERGE_MS = 1000;

/**
 * Listas de cada parte que voltam por item (as mesmas que vão por item no comando, mais as barras e
 * as etiquetas, que também têm id: desfazer a sua mudança no Corpo não volta a Mente de outra pessoa).
 */
export const SHEET_UNDO_SHAPES: Readonly<Record<SheetTarget, ListShape>> = {
  sheet: SHEET_LISTS,
  status: { bars: {}, tags: {} },
  name: {},
  guild: { ...GUILD_LISTS, bars: {}, tags: {} },
  members: {},
};

// --- Passos --------------------------------------------------------------------

/**
 * Passo de uma alteração: os campos de `patch` que mudam algo em `current`, com o valor de antes e
 * o de depois. `null` se nada muda (não entra na pilha).
 */
export function sheetStep(target: SheetTarget, current: object, patch: object, at: number): SheetStep | null {
  const now = current as Record<string, unknown>;
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (sameValue(now[key], value)) continue;
    before[key] = now[key];
    after[key] = value;
  }
  if (!Object.keys(after).length) return null;
  return { target, before, after, key: stepKey(target, before, after), at };
}

/**
 * Chave do gesto: a parte, os campos e, nas listas, os itens e campos de item alterados. Criar,
 * apagar ou reordenar itens não junta com nada (`null`): cada um é um passo.
 */
export function stepKey(target: SheetTarget, before: Record<string, unknown>, after: Record<string, unknown>): string | null {
  const shape = SHEET_UNDO_SHAPES[target];
  const parts: string[] = [];
  for (const field of Object.keys(after).sort()) {
    const sub = shapeOf(shape, field);
    const diff = sub && Array.isArray(before[field]) && Array.isArray(after[field]) ? diffList(before[field], after[field], sub) : null;
    if (!diff) {
      parts.push(field);
      continue;
    }
    const edits = editPaths(diff);
    if (!edits) return null;
    parts.push(...edits.map((path) => `${field}/${path}`));
  }
  return `${target}:${parts.join('|')}`;
}

/** Caminhos dos campos alterados numa diferença só de alterações (`null` se cria, apaga ou reordena). */
function editPaths(diff: ListPatch): string[] | null {
  if (diff.add?.length || diff.remove?.length || diff.order) return null;
  const paths: string[] = [];
  for (const edit of diff.edit ?? []) {
    const own = itemPaths(edit);
    if (!own) return null;
    paths.push(...own.map((p) => `${edit.id}.${p}`));
  }
  return paths.sort();
}

function itemPaths(edit: ItemPatch): string[] | null {
  const paths = Object.keys(edit.set ?? {});
  for (const [field, sub] of Object.entries(edit.lists ?? {})) {
    const nested = editPaths(sub);
    if (!nested) return null;
    paths.push(...nested.map((p) => `${field}/${p}`));
  }
  return paths;
}

// --- Desfazer e refazer --------------------------------------------------------

/** Valores a gravar para desfazer o passo sobre a ficha atual (`current`, a parte do passo). */
export function undoValues(current: object, step: SheetStep): Record<string, unknown> {
  return stepValues(current, step.after, step.before, SHEET_UNDO_SHAPES[step.target]);
}

/** Valores a gravar para refazer o passo sobre a ficha atual. */
export function redoValues(current: object, step: SheetStep): Record<string, unknown> {
  return stepValues(current, step.before, step.after, SHEET_UNDO_SHAPES[step.target]);
}

/**
 * Leva os campos do passo de `from` para `to` sobre a ficha atual: listas com id por item (só os
 * itens e campos que mudaram entre `from` e `to`), o resto com o valor de `to` (`undefined` = o
 * campo não existia e volta a não existir).
 */
function stepValues(current: object, from: Record<string, unknown>, to: Record<string, unknown>, shape: ListShape): Record<string, unknown> {
  const now = current as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const field of Object.keys(to)) {
    const sub = shapeOf(shape, field);
    const lists = sub && Array.isArray(from[field]) && Array.isArray(to[field]) && Array.isArray(now[field]);
    const diff = lists ? diffList(from[field] as unknown[], to[field] as unknown[], sub) : null;
    out[field] = diff ? applyListPatch(now[field] as unknown[], diff) : to[field];
  }
  return out;
}

// --- Pilhas ---------------------------------------------------------------------

/**
 * Guarda um passo novo: some o refazer (a história mudou) e, se for a continuação do mesmo gesto
 * (mesma chave, pouco depois), fica um só, com o "antes" do primeiro e o "depois" do último.
 */
export function pushSheetStep(stacks: SheetStacks, step: SheetStep): SheetStacks {
  const last = stacks.done.at(-1);
  if (last && step.key && last.key === step.key && step.group === undefined && last.group === undefined && step.at - last.at < SHEET_UNDO_MERGE_MS) {
    const merged = { ...last, before: { ...step.before, ...last.before }, after: { ...last.after, ...step.after }, at: step.at };
    return { done: [...stacks.done.slice(0, -1), merged], undone: [] };
  }
  return { done: [...stacks.done, step].slice(-SHEET_UNDO_LIMIT), undone: [] };
}

/**
 * Passa o passo do topo de `from` para a outra pilha (desfeito vai para o refazer e vice-versa).
 * Ele chega lá sem chave: o próximo passo não se junta a ele.
 */
export function moveSheetStep(stacks: SheetStacks, from: keyof SheetStacks): SheetStacks {
  const step = stacks[from].at(-1);
  if (!step) return stacks;
  const moved = { ...step, key: null };
  return from === 'done'
    ? { done: stacks.done.slice(0, -1), undone: [...stacks.undone, moved] }
    : { done: [...stacks.done, moved], undone: stacks.undone.slice(0, -1) };
}

function shapeOf(shape: ListShape, key: string): ListShape | undefined {
  return Object.prototype.hasOwnProperty.call(shape, key) ? shape[key] : undefined;
}
