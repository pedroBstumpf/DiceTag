import { describe, expect, it } from 'vitest';
import {
  ItemPatch,
  ListPatch,
  SHEET_LISTS,
  applyItemPatch,
  applyListPatch,
  applyListPatches,
  composeFieldPatches,
  composeListPatches,
  diffList,
  isEmptyListPatch,
  splitListFields,
} from './sheet-lists';

// --- Dados ---------------------------------------------------------------------

type Page = {
  id: string;
  title: string;
  content: string;
};
const page = (id: string, content = '', title = id): Page => ({ id, title, content });

type Tag = {
  id: string;
  text: string;
  level: number;
};
type Theme = {
  id: string;
  name: string;
  tags: Tag[];
};
const tag = (id: string, level = 1): Tag => ({ id, text: id, level });
const theme = (id: string, tags: Tag[], name = id): Theme => ({ id, name, tags });

/** Aplicar a diferença de `before` para `after` sobre `before` dá `after`. */
function roundTrip(before: unknown[], after: unknown[], shape = {}): void {
  const diff = diffList(before, after, shape);
  expect(diff).not.toBeNull();
  expect(applyListPatch(before, diff as ListPatch)).toEqual(after);
}

describe('diffList', () => {
  it('nada mudou: diferença vazia', () => {
    const list = [page('a'), page('b')];
    const diff = diffList(list, [page('a'), page('b')]);
    expect(diff).toEqual({});
    expect(isEmptyListPatch(diff as ListPatch)).toBe(true);
  });

  it('só os campos alterados do item, e o campo apagado vira null', () => {
    const before = [{ id: 'i', itemId: 'espada', name: 'Lâmina' }];
    const after = [{ id: 'i', itemId: 'espada', quantity: 2 }];
    expect(diffList(before, after)).toEqual({ edit: [{ id: 'i', set: { name: null, quantity: 2 } }] });
    roundTrip(before, after);
  });

  it('novos no fim e removidos não mandam a ordem', () => {
    const before = [page('a'), page('b'), page('c')];
    const after = [page('a'), page('c'), page('d')];
    expect(diffList(before, after)).toEqual({ remove: ['b'], add: [page('d')] });
    roundTrip(before, after);
  });

  it('ordem trocada (ou novo no meio) manda a ordem final', () => {
    roundTrip([page('a'), page('b')], [page('b'), page('a')]);
    expect(diffList([page('a'), page('b')], [page('b'), page('a')])).toEqual({ order: ['b', 'a'] });
    roundTrip([page('a'), page('b')], [page('a'), page('x'), page('b')]);
  });

  it('sublistas por item: o Aspecto do tema vai sozinho', () => {
    const before = [theme('t1', [tag('forca', 3), tag('fuga')])];
    const after = [theme('t1', [tag('forca', 4), tag('fuga')])];
    expect(diffList(before, after, SHEET_LISTS.themes)).toEqual({
      edit: [{ id: 't1', lists: { tags: { edit: [{ id: 'forca', set: { level: 4 } }] } } }],
    });
    roundTrip(before, after, SHEET_LISTS.themes);
  });

  it('sem a forma da sublista, ela vai inteira no campo do item', () => {
    const before = [theme('t1', [tag('forca')])];
    const after = [theme('t1', [tag('forca'), tag('fuga')])];
    expect(diffList(before, after)).toEqual({ edit: [{ id: 't1', set: { tags: after[0].tags } }] });
  });

  it('item sem id ou id repetido: não compara (a lista vai inteira)', () => {
    expect(diffList([page('a'), page('a')], [page('a')])).toBeNull();
    expect(diffList([{ text: 'x' }], [])).toBeNull();
    expect(diffList(['Nobre'], ['Nobre', 'Exilado'])).toBeNull();
  });
});

describe('applyListPatch: duas pessoas na mesma lista', () => {
  it('o jogador escreve no Jornal enquanto o mestre cria uma página: as duas ficam', () => {
    const base = [page('background'), page('journal')];
    const player = diffList(base, [page('background'), page('journal', 'Chegamos à vila')]) as ListPatch;
    const gm = diffList(base, [...base, page('mapa', 'Rotas')]) as ListPatch;
    expect(applyListPatch(applyListPatch(base, player), gm)).toEqual([page('background'), page('journal', 'Chegamos à vila'), page('mapa', 'Rotas')]);
    expect(applyListPatch(applyListPatch(base, gm), player)).toEqual([page('background'), page('journal', 'Chegamos à vila'), page('mapa', 'Rotas')]);
  });

  it('campos diferentes do mesmo item: o mestre no nome do tema, a rolagem no nível do Aspecto', () => {
    const base = [theme('t1', [tag('forca', 3)], 'Guerreiro')];
    const gm = diffList(base, [theme('t1', [tag('forca', 3)], 'Mercenário')], SHEET_LISTS.themes) as ListPatch;
    const roll = diffList(base, [theme('t1', [tag('forca', 4)], 'Guerreiro')], SHEET_LISTS.themes) as ListPatch;
    expect(applyListPatch(applyListPatch(base, roll), gm)).toEqual([theme('t1', [tag('forca', 4)], 'Mercenário')]);
  });

  it('mesmo campo do mesmo item: vale o último', () => {
    const base = [page('journal')];
    const a = diffList(base, [page('journal', 'A')]) as ListPatch;
    const b = diffList(base, [page('journal', 'B')]) as ListPatch;
    expect(applyListPatch(applyListPatch(base, a), b)).toEqual([page('journal', 'B')]);
  });

  it('alteração de item que outra pessoa removeu é ignorada', () => {
    const base = [page('a'), page('b')];
    const edit = diffList(base, [page('a'), page('b', 'texto')]) as ListPatch;
    expect(applyListPatch([page('a')], edit)).toEqual([page('a')]);
  });

  it('reordenar não perde a página criada por outra pessoa (fica no fim)', () => {
    const base = [page('a'), page('b')];
    const reorder = diffList(base, [page('b'), page('a')]) as ListPatch;
    expect(applyListPatch([page('a'), page('b'), page('c')], reorder)).toEqual([page('b'), page('a'), page('c')]);
  });

  it('aplicar duas vezes dá o mesmo resultado (reenvio depois de reconectar)', () => {
    const base = [page('a'), page('b')];
    const after = [page('c'), page('a', 'x')];
    const diff = diffList(base, after) as ListPatch;
    expect(applyListPatch(applyListPatch(base, diff), diff)).toEqual(after);
  });

  it('não troca o protótipo com a chave __proto__', () => {
    const item = applyItemPatch(page('a'), JSON.parse('{"id":"a","set":{"__proto__":{"hack":true}}}') as ItemPatch);
    expect((item as unknown as { hack?: boolean }).hack).toBeUndefined();
  });
});

describe('splitListFields e applyListPatches', () => {
  const sheet = { eiros: 1, labels: ['Nobre'], notes: [page('journal')], themes: [theme('t1', [tag('forca')])] };

  it('listas por item; o resto (e listas sem id) inteiro; lista igual fica de fora', () => {
    const out = splitListFields(sheet, { eiros: 3, labels: ['Nobre', 'Exilado'], notes: [page('journal', 'oi')], themes: sheet.themes }, SHEET_LISTS);
    expect(out.fields).toEqual({ eiros: 3, labels: ['Nobre', 'Exilado'] });
    expect(out.lists).toEqual({ notes: { edit: [{ id: 'journal', set: { content: 'oi' } }] } });
  });

  it('sem diferença nenhuma: sem listas', () => {
    expect(splitListFields(sheet, { notes: [page('journal')] }, SHEET_LISTS)).toEqual({ fields: {} });
  });

  it('aplica cada lista; sem listas, o mesmo objeto', () => {
    expect(applyListPatches(sheet, { notes: { add: [page('x')] } }).notes).toEqual([page('journal'), page('x')]);
    expect(applyListPatches(sheet, undefined)).toBe(sheet);
    expect(applyListPatches(sheet, {})).toBe(sheet);
  });
});

describe('composeListPatches / composeFieldPatches (rajadas)', () => {
  /** Juntar as diferenças dá o mesmo que aplicá-las uma depois da outra. */
  function same(base: unknown[], ...steps: unknown[][]): void {
    const shape = SHEET_LISTS.themes;
    let list = base;
    let total: ListPatch = {};
    for (const step of steps) {
      const diff = diffList(list, step, shape) as ListPatch;
      total = composeListPatches(total, diff);
      list = step;
    }
    expect(applyListPatch(base, total)).toEqual(list);
    // Também sobre uma lista que outra pessoa mudou: o mesmo que aplicar em sequência
    const other = [...base, page('outra')];
    let sequential = other;
    let prev = base;
    for (const step of steps) {
      sequential = applyListPatch(sequential, diffList(prev, step, shape) as ListPatch);
      prev = step;
    }
    expect(applyListPatch(other, total)).toEqual(sequential);
  }

  it('digitar em duas páginas na mesma rajada: as duas ficam', () => {
    const base = [page('a'), page('b')];
    same(base, [page('a', '1'), page('b')], [page('a', '1'), page('b', '2')]);
  });

  it('criar, editar e apagar na mesma rajada', () => {
    const base = [page('a')];
    same(base, [page('a'), page('n')], [page('a'), page('n', 'texto')], [page('n', 'texto')]);
    same(base, [page('a'), page('n')], [page('a')]);
  });

  it('reordenar e depois criar', () => {
    const base = [page('a'), page('b')];
    same(base, [page('b'), page('a')], [page('b'), page('a'), page('c')]);
  });

  it('sublistas juntadas por item', () => {
    const base = [theme('t1', [tag('forca')])];
    same(base, [theme('t1', [tag('forca', 2)])], [theme('t1', [tag('forca', 2), tag('fuga')])], [theme('t1', [tag('fuga')], 'Novo')]);
  });

  it('campo inteiro depois de lista por item vence; lista por item depois de campo inteiro entra nele', () => {
    const whole = [page('a', 'inteiro')];
    expect(composeFieldPatches({ patch: {}, lists: { notes: { add: [page('x')] } } }, { patch: { notes: whole } })).toEqual({ patch: { notes: whole } });
    expect(composeFieldPatches({ patch: { notes: whole } }, { patch: {}, lists: { notes: { add: [page('x')] } } })).toEqual({
      patch: { notes: [...whole, page('x')] },
    });
  });
});
