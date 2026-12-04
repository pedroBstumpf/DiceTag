import { describe, expect, it } from 'vitest';
import {
  EMPTY_SHEET_STACKS,
  SHEET_UNDO_LIMIT,
  SHEET_UNDO_MERGE_MS,
  SheetStep,
  moveSheetStep,
  pushSheetStep,
  redoValues,
  sheetStep,
  stepKey,
  undoValues,
} from './sheet-history';

// --- Dados ---------------------------------------------------------------------

const page = (id: string, content = '') => ({ id, title: id, content });
const tag = (id: string, level = 1) => ({ id, text: id, level });
const theme = (id: string, tags: ReturnType<typeof tag>[], name = id) => ({ id, name, tags, flaws: [] });
const sheet = () => ({ eiros: 5, labels: ['Nobre'], notes: [page('background'), page('journal')], themes: [theme('t1', [tag('forca', 3)], 'Guerreira')] });

/** Passo obrigatório (falha o teste se nada mudou). */
function step(target: SheetStep['target'], current: object, patch: object, at = 0): SheetStep {
  const s = sheetStep(target, current, patch, at);
  expect(s).not.toBeNull();
  return s as SheetStep;
}

describe('sheetStep', () => {
  it('só os campos que mudaram, com antes e depois', () => {
    expect(step('sheet', sheet(), { eiros: 7, labels: ['Nobre'] })).toMatchObject({ before: { eiros: 5 }, after: { eiros: 7 } });
  });

  it('nada mudou: sem passo', () => {
    expect(sheetStep('sheet', sheet(), { eiros: 5 }, 0)).toBeNull();
    expect(sheetStep('sheet', sheet(), {}, 0)).toBeNull();
  });

  it('campo que não existia volta a não existir', () => {
    const s = step('sheet', sheet(), { size: 3 });
    expect(undoValues({ ...sheet(), size: 3 }, s)).toEqual({ size: undefined });
  });
});

describe('desfazer e refazer sobre a ficha atual', () => {
  it('campo simples: volta o valor de antes; refazer, o de depois', () => {
    const s = step('sheet', sheet(), { eiros: 7 });
    expect(undoValues({ eiros: 7 }, s)).toEqual({ eiros: 5 });
    expect(redoValues({ eiros: 5 }, s)).toEqual({ eiros: 7 });
  });

  it('texto da página: volta só a página do passo, não a que outra pessoa criou depois', () => {
    const before = sheet();
    const s = step('sheet', before, { notes: [page('background'), page('journal', 'Chegamos à vila')] });
    const now = [page('background'), page('journal', 'Chegamos à vila'), page('mapa', 'rotas')];
    expect(undoValues({ notes: now }, s)).toEqual({ notes: [page('background'), page('journal'), page('mapa', 'rotas')] });
  });

  it('nível do Aspecto: volta o nível, o nome do tema que o mestre trocou fica', () => {
    const s = step('sheet', sheet(), { themes: [theme('t1', [tag('forca', 4)], 'Guerreira')] });
    const now = [theme('t1', [tag('forca', 4)], 'Mercenária')];
    expect(undoValues({ themes: now }, s)).toEqual({ themes: [theme('t1', [tag('forca', 3)], 'Mercenária')] });
  });

  it('item apagado volta; item criado sai', () => {
    const removed = step('sheet', sheet(), { notes: [page('background')] });
    expect(undoValues({ notes: [page('background')] }, removed)).toEqual({ notes: [page('background'), page('journal')] });
    const added = step('sheet', sheet(), { notes: [...sheet().notes, page('nova')] });
    expect(undoValues({ notes: [...sheet().notes, page('nova')] }, added)).toEqual({ notes: sheet().notes });
    expect(redoValues({ notes: sheet().notes }, added)).toEqual({ notes: [...sheet().notes, page('nova')] });
  });

  it('barras por item: desfazer o Corpo não volta a Mente de outra pessoa', () => {
    const bar = (id: string, value: number) => ({ id, label: id, color: '#fff', value, max: 24 });
    const s = step('status', { bars: [bar('corpo', 24), bar('mente', 24)], tags: [] }, { bars: [bar('corpo', 20), bar('mente', 24)] });
    expect(undoValues({ bars: [bar('corpo', 20), bar('mente', 10)], tags: [] }, s)).toEqual({ bars: [bar('corpo', 24), bar('mente', 10)] });
  });

  it('rótulos (texto sem id) e nome voltam inteiros', () => {
    expect(undoValues({ labels: ['Nobre', 'Exilado', 'Outro'] }, step('sheet', sheet(), { labels: ['Nobre', 'Exilado'] }))).toEqual({ labels: ['Nobre'] });
    expect(undoValues({ name: 'Ana Maria' }, step('name', { name: 'Ana' }, { name: 'Ana Maria' }))).toEqual({ name: 'Ana' });
  });
});

describe('chave do gesto', () => {
  it('mesmo campo do mesmo item: mesma chave; outro item ou campo: outra', () => {
    const typing = (content: string) => stepKey('sheet', { notes: sheet().notes }, { notes: [page('background'), page('journal', content)] });
    expect(typing('a')).toBe(typing('ab'));
    expect(typing('a')).toBe('sheet:notes/journal.content');
    expect(stepKey('sheet', { notes: sheet().notes }, { notes: [page('background', 'x'), page('journal')] })).not.toBe(typing('a'));
    expect(stepKey('sheet', { eiros: 1 }, { eiros: 2 })).toBe('sheet:eiros');
  });

  it('Aspecto dentro do tema tem caminho próprio', () => {
    expect(stepKey('sheet', { themes: sheet().themes }, { themes: [theme('t1', [tag('forca', 4)], 'Guerreira')] })).toBe(
      'sheet:themes/t1.tags/forca.level',
    );
  });

  it('criar, apagar ou reordenar não junta com nada', () => {
    expect(stepKey('sheet', { notes: sheet().notes }, { notes: [page('background')] })).toBeNull();
    expect(stepKey('sheet', { notes: sheet().notes }, { notes: [page('journal'), page('background')] })).toBeNull();
  });
});

describe('pilhas', () => {
  const typed = (content: string, at: number) => step('sheet', { notes: [page('journal')] }, { notes: [page('journal', content)] }, at);

  it('digitação seguida vira um passo: o antes do primeiro, o depois do último', () => {
    let stacks = pushSheetStep(EMPTY_SHEET_STACKS, typed('a', 0));
    stacks = pushSheetStep(stacks, { ...typed('ab', 300), before: { notes: [page('journal', 'a')] } });
    expect(stacks.done).toHaveLength(1);
    expect(stacks.done[0].before).toEqual({ notes: [page('journal')] });
    expect(stacks.done[0].after).toEqual({ notes: [page('journal', 'ab')] });
  });

  it('depois de uma pausa, outro passo', () => {
    let stacks = pushSheetStep(EMPTY_SHEET_STACKS, typed('a', 0));
    stacks = pushSheetStep(stacks, typed('ab', SHEET_UNDO_MERGE_MS + 1));
    expect(stacks.done).toHaveLength(2);
  });

  it('desfazer leva ao refazer; passo novo apaga o refazer; o desfeito não junta com o próximo', () => {
    let stacks = pushSheetStep(EMPTY_SHEET_STACKS, typed('a', 0));
    stacks = moveSheetStep(stacks, 'done');
    expect(stacks.done).toHaveLength(0);
    expect(stacks.undone[0].key).toBeNull();
    stacks = moveSheetStep(stacks, 'undone');
    expect(stacks.done).toHaveLength(1);
    stacks = pushSheetStep(moveSheetStep(stacks, 'done'), typed('x', 100));
    expect(stacks.undone).toHaveLength(0);
    expect(moveSheetStep(EMPTY_SHEET_STACKS, 'done')).toBe(EMPTY_SHEET_STACKS);
  });

  it('guarda no máximo o limite de passos', () => {
    let stacks = EMPTY_SHEET_STACKS;
    for (let i = 0; i < SHEET_UNDO_LIMIT + 5; i++) stacks = pushSheetStep(stacks, step('sheet', { eiros: i }, { eiros: i + 1 }, i * 10_000));
    expect(stacks.done).toHaveLength(SHEET_UNDO_LIMIT);
    expect(stacks.done[0].before).toEqual({ eiros: 5 });
  });
});
