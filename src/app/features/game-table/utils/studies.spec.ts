import { CharacterSheet, CharacterStudy, ThemeTag, defaultSheet } from '../../../core/models/table-session.model';
import { linkedTagOf, studyEventsText, studyGoal, studyMaxed, studyName, trainSheetStudies, trainedTagIds } from './studies';

/** Ficha de teste: tema 1 com o Aspecto Lâmina (2) e o Defeito Raiva (−2); estudos vazios. */
function sheetWith(studies: Partial<CharacterStudy>[] = [], lamina = 2, raiva = -2): CharacterSheet {
  const sheet = defaultSheet();
  sheet.themes[0] = {
    ...sheet.themes[0],
    tags: [{ id: 'lamina', text: 'Lâmina', level: lamina }],
    flaws: raiva ? [{ id: 'raiva', text: 'Raiva', level: raiva }] : [],
  };
  sheet.studies = sheet.studies.map((s, i) => ({ ...s, ...studies[i] }));
  return sheet;
}
const newTagId = (id: string) => `novo-${id}`;
const train = (sheet: CharacterSheet, trained: string[], gain: number) => trainSheetStudies(sheet, new Set(trained), gain, newTagId);

describe('estudos ligados a aspectos', () => {
  it('linkedTagOf acha Aspecto e Defeito; vínculo órfão = null', () => {
    const sheet = sheetWith();
    expect(linkedTagOf({ id: 's', text: '', sa: 0, sn: 0, tagId: 'lamina' }, sheet.themes)).toMatchObject({ flaw: false, themeIndex: 0 });
    expect(linkedTagOf({ id: 's', text: '', sa: 0, sn: 0, tagId: 'raiva' }, sheet.themes)).toMatchObject({ flaw: true, themeIndex: 0 });
    expect(linkedTagOf({ id: 's', text: '', sa: 0, sn: 0, tagId: 'apagada' }, sheet.themes)).toBeNull();
    expect(linkedTagOf({ id: 's', text: '', sa: 0, sn: 0 }, sheet.themes)).toBeNull();
  });

  it('SN: ligado = |nível| × 6; livre = o do mestre; Aspecto 6 = nível máximo', () => {
    const { themes } = sheetWith();
    expect(studyGoal({ id: 's', text: 'Lâmina', sa: 0, sn: 0, tagId: 'lamina' }, themes)).toBe(12);
    expect(studyGoal({ id: 's', text: 'Raiva', sa: 0, sn: 0, tagId: 'raiva' }, themes)).toBe(12);
    expect(studyGoal({ id: 's', text: 'Fogo', sa: 0, sn: 4 }, themes)).toBe(4);
    expect(studyMaxed({ id: 's', text: 'Lâmina', sa: 0, sn: 0, tagId: 'lamina' }, sheetWith([], 6).themes)).toBe(true);
    expect(studyMaxed({ id: 's', text: 'Lâmina', sa: 0, sn: 0, tagId: 'lamina' }, themes)).toBe(false);
  });

  it('Aspecto sobe de nível e a sobra de SA fica para o próximo', () => {
    const out = train(sheetWith([{ text: 'Lâmina', sa: 11, tagId: 'lamina' }]), ['lamina'], 2);
    expect(out.sheet.themes[0].tags[0].level).toBe(3);
    expect(out.sheet.studies[0]).toMatchObject({ sa: 1, tagId: 'lamina' });
    expect(out.events).toEqual([{ kind: 'aspect-up', name: 'Lâmina', level: 3 }]);
  });

  it('treina pelo id do estudo ou da tag, uma vez só', () => {
    const out = train(sheetWith([{ text: 'Lâmina', sa: 0, tagId: 'lamina' }]), ['study-1', 'lamina'], 1);
    expect(out.sheet.studies[0].sa).toBe(1);
  });

  it('Aspecto no nível 6 não treina (mesma ficha)', () => {
    const sheet = sheetWith([{ text: 'Lâmina', sa: 3, tagId: 'lamina' }], 6);
    const out = train(sheet, ['lamina'], 2);
    expect(out.sheet).toBe(sheet);
    expect(out.events).toEqual([]);
  });

  it('Defeito treinado perde ônus: −2 → −1', () => {
    const out = train(sheetWith([{ text: 'Raiva', sa: 11, tagId: 'raiva' }]), ['raiva'], 1);
    expect(out.sheet.themes[0].flaws[0].level).toBe(-1);
    expect(out.sheet.studies[0]).toMatchObject({ sa: 0, tagId: 'raiva' });
    expect(out.events).toEqual([{ kind: 'flaw-down', name: 'Raiva', level: -1 }]);
  });

  it('Defeito −1 completo some, e o card do estudo fica vazio', () => {
    const out = train(sheetWith([{ text: 'Raiva', sa: 5, tagId: 'raiva' }], 2, -1), ['raiva'], 1);
    expect(out.sheet.themes[0].flaws).toEqual([]);
    expect(out.sheet.studies[0]).toEqual({ id: 'study-1', text: '', sa: 0, sn: 0 });
    expect(out.events).toEqual([{ kind: 'flaw-gone', name: 'Raiva' }]);
  });

  it('estudo livre completo cria o Aspecto no tema da mesma posição e passa a ficar ligado', () => {
    const out = train(sheetWith([{}, { text: 'Fogo', sa: 3, sn: 4 }]), ['study-2'], 2);
    expect(out.sheet.themes[1].tags.at(-1)).toEqual({ id: 'novo-study-2', text: 'Fogo', level: 1 });
    expect(out.sheet.studies[1]).toMatchObject({ sa: 1, tagId: 'novo-study-2' });
    expect(out.events).toEqual([{ kind: 'aspect-new', name: 'Fogo' }]);
  });

  it('estudo livre sem SN só acumula SA', () => {
    const out = train(sheetWith([{ text: 'Fogo', sa: 3, sn: 0 }]), ['study-1'], 1);
    expect(out.sheet.studies[0].sa).toBe(4);
    expect(out.events).toEqual([]);
  });

  it('tema cheio (30 Aspectos): não cria, guarda o SA e avisa', () => {
    const sheet = sheetWith([{}, { text: 'Fogo', sa: 3, sn: 4 }]);
    sheet.themes[1] = { ...sheet.themes[1], tags: Array.from({ length: 30 }, (_, i): ThemeTag => ({ id: `t${i}`, text: `T${i}`, level: 1 })) };
    const out = train(sheet, ['study-2'], 2);
    expect(out.sheet.themes[1].tags).toHaveLength(30);
    expect(out.sheet.studies[1]).toMatchObject({ sa: 5, sn: 4 });
    expect(out.sheet.studies[1].tagId).toBeUndefined();
    expect(out.events).toEqual([{ kind: 'theme-full', name: 'Fogo' }]);
  });

  it('sem mudança devolve a mesma ficha: falha crítica com SA 0, estudo sem texto', () => {
    const zero = sheetWith([{ text: 'Lâmina', sa: 0, tagId: 'lamina' }]);
    expect(train(zero, ['lamina'], -1).sheet).toBe(zero);
    const blank = sheetWith([{ text: '  ', sa: 0, sn: 4 }]);
    expect(train(blank, ['study-1'], 2).sheet).toBe(blank);
  });

  it('vínculo órfão se comporta como estudo livre', () => {
    const out = train(sheetWith([{ text: 'Velha', sa: 0, sn: 0, tagId: 'apagada' }]), ['study-1', 'apagada'], 1);
    expect(out.sheet.studies[0].sa).toBe(1);
    expect(out.events).toEqual([]);
  });

  it('falha crítica nunca completa: estudo já completo (SA ≥ SN) só perde SA', () => {
    const out = train(sheetWith([{ text: 'Fogo', sa: 5, sn: 4 }]), ['study-1'], -1);
    expect(out.sheet.studies[0]).toMatchObject({ sa: 4, sn: 4 });
    expect(out.sheet.studies[0].tagId).toBeUndefined();
    expect(out.sheet.themes[0].tags).toHaveLength(1);
    expect(out.events).toEqual([]);
  });

  it('nome do estudo: o da tag ligada (renomear o Aspecto renomeia o estudo); livre ou órfão, o próprio', () => {
    const sheet = sheetWith([{ text: 'Lâmina', tagId: 'lamina' }, { text: 'Fogo' }, { text: 'Velha', tagId: 'apagada' }]);
    sheet.themes[0].tags[0] = { ...sheet.themes[0].tags[0], text: 'Lâmina Curta' };
    expect(sheet.studies.map((s) => studyName(s, sheet.themes))).toEqual(['Lâmina Curta', 'Fogo', 'Velha']);
  });

  it('trainedTagIds: só as tags com vínculo válido', () => {
    const sheet = sheetWith([{ text: 'Lâmina', tagId: 'lamina' }, { text: 'Velha', tagId: 'apagada' }]);
    expect(trainedTagIds(sheet)).toEqual(new Set(['lamina']));
  });

  it('avisos do chat, um por linha', () => {
    expect(
      studyEventsText([
        { kind: 'aspect-up', name: 'Lâmina', level: 3 },
        { kind: 'flaw-down', name: 'Raiva', level: -1 },
        { kind: 'flaw-gone', name: 'Raiva' },
        { kind: 'aspect-new', name: 'Fogo' },
        { kind: 'theme-full', name: 'Fogo' },
      ]),
    ).toBe(
      [
        '⭐ Lâmina subiu para o nível 3!',
        '⭐ Defeito Raiva diminuiu para −1!',
        '⭐ Defeito Raiva superado!',
        '⭐ Novo Aspecto: Fogo (nível 1)!',
        '⚠ Fogo completou, mas o tema já tem 30 Aspectos.',
      ].join('\n'),
    );
  });
});
