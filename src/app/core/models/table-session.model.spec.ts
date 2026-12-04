import {
  DEFAULT_STATUS_MAX,
  LEGACY_STATUS_MAX,
  STATUS_BARS,
  TokenBar,
  defaultSheet,
  defaultToken,
  isBlankNote,
  isDown,
  isStatusBar,
  normalizeSheet,
  rebaseStatusBars,
  withFixedNotePages,
  withStatusBars,
} from './table-session.model';

describe('withStatusBars', () => {
  it('cria Corpo, Mente e Espírito quando não há barras', () => {
    const bars = withStatusBars([]);
    expect(bars.map((b) => b.label)).toEqual(['Corpo', 'Mente', 'Espírito']);
    expect(bars.every((b) => b.value === DEFAULT_STATUS_MAX && b.max === DEFAULT_STATUS_MAX)).toBe(true);
  });

  it('mantém valor e máximo salvos, mas fixa rótulo e cor', () => {
    const saved: TokenBar = { id: STATUS_BARS[1].id, label: 'Outro', value: 3, max: 8, color: '#000000' };
    const mind = withStatusBars([saved])[1];
    expect(mind).toEqual({ ...STATUS_BARS[1], value: 3, max: 8 });
  });

  it('deixa as barras extras depois das de status, na ordem', () => {
    const extra: TokenBar = { id: 'pv', label: 'PV', value: 5, max: 5, color: '#ef4444' };
    const bars = withStatusBars([extra, { ...STATUS_BARS[2], value: 1, max: 2 }]);
    expect(bars.map((b) => b.id)).toEqual([...STATUS_BARS.map((s) => s.id), 'pv']);
    expect(isStatusBar(bars[3])).toBe(false);
  });
});

describe('rebaseStatusBars (padrão 24 → 12)', () => {
  const full = (max: number) => STATUS_BARS.map((s) => ({ ...s, value: max, max }));

  it('personagens e NPCs novos começam em 12/12', () => {
    expect(DEFAULT_STATUS_MAX).toBe(12);
    expect(defaultToken('character').bars.filter(isStatusBar).every((b) => b.value === 12 && b.max === 12)).toBe(true);
  });

  it('barras cheias no padrão antigo passam para 12/12', () => {
    const bars = rebaseStatusBars(full(LEGACY_STATUS_MAX));
    expect(bars.every((b) => b.value === 12 && b.max === 12)).toBe(true);
  });

  it('barras alteradas (abaixo do máximo ou máximo editado) e extras ficam como estão', () => {
    const hurt = { ...STATUS_BARS[0], value: 20, max: 24 };
    const edited = { ...STATUS_BARS[1], value: 30, max: 30 };
    const extra = { id: 'pv', label: 'PV', value: 24, max: 24, color: '#fff' };
    const bars = [hurt, edited, extra];
    expect(rebaseStatusBars(bars)).toBe(bars);
  });

  it('desconta o que a raça somou: 26/26 com +2 de raça vira 14/14', () => {
    const body = { ...STATUS_BARS[0], value: 26, max: 26 };
    const [rebased] = rebaseStatusBars([body], { race: { labels: [], mods: { 'status-body': 2 } } });
    expect(rebased).toMatchObject({ value: 14, max: 14 });
    // Sem a raça, 26 não é o padrão antigo
    expect(rebaseStatusBars([body])[0]).toBe(body);
  });
});

describe('isDown', () => {
  it('só barras de status zeradas contam', () => {
    const bars = withStatusBars([]);
    expect(isDown(bars)).toBe(false);
    expect(isDown(bars.map((b, i) => (i === 1 ? { ...b, value: 0 } : b)))).toBe(true);
    expect(isDown([...bars, { id: 'pv', label: 'PV', value: 0, max: 5, color: '#fff' }])).toBe(false);
  });
});

describe('padrões da ficha', () => {
  it('personagem e NPC nascem com as barras de status; outros tipos sem barras', () => {
    expect(defaultToken('character').bars.filter(isStatusBar)).toHaveLength(3);
    expect(defaultToken('npc').bars.filter(isStatusBar)).toHaveLength(3);
    expect(defaultToken('automation').bars).toEqual([]);
  });

  it('ficha vazia tem três temas', () => {
    expect(defaultSheet().themes).toHaveLength(3);
  });

  it('fichas antigas ganham objetivo nos temas e os três estudos', () => {
    const old = normalizeSheet({ themes: [{ id: 'theme-1', name: 'Espada', tags: [], flaws: [] } as never] });
    expect(old.themes[0]).toMatchObject({ name: 'Espada', goal: '', goalProgress: 0 });
    expect(old.studies.map((s) => s.id)).toEqual(['study-1', 'study-2', 'study-3']);
    const kept = normalizeSheet({ studies: [{ id: 'study-1', text: 'Alquimia', sa: 2, sn: 5 }] });
    expect(kept.studies[0]).toEqual({ id: 'study-1', text: 'Alquimia', sa: 2, sn: 5 });
    expect(kept.studies).toHaveLength(3);
  });
});

describe('páginas fixas das anotações', () => {
  it('ficha nova começa com Background e Jornal', () => {
    expect(defaultSheet().notes.map((p) => p.title)).toEqual(['Background', 'Jornal']);
  });

  it('mantém o texto das fixas, fixa o título e deixa as do jogador depois, na ordem', () => {
    const notes = withFixedNotePages([
      { id: 'b', title: 'Viagem', content: '<p>2</p>' },
      { id: 'journal', title: 'Outro nome', content: '<p>dia 1</p>' },
      { id: 'a', title: 'Mapa', content: '' },
    ]);
    expect(notes.map((p) => p.id)).toEqual(['background', 'journal', 'b', 'a']);
    expect(notes[1]).toEqual({ id: 'journal', title: 'Jornal', content: '<p>dia 1</p>' });
  });

  it('descarta a antiga página padrão vazia, mas não a que tem texto', () => {
    expect(normalizeSheet({ notes: [{ id: 'page-1', title: 'Página 1', content: '<p></p>' }] }).notes).toHaveLength(2);
    expect(normalizeSheet({ notes: [{ id: 'page-1', title: 'Página 1', content: '<p>oi</p>' }] }).notes).toHaveLength(3);
  });

  it('página vazia: só tags e espaços', () => {
    expect(isBlankNote('')).toBe(true);
    expect(isBlankNote('<p></p><p> <br></p>')).toBe(true);
    expect(isBlankNote('<p>oi</p>')).toBe(false);
    expect(isBlankNote('texto sem tags')).toBe(false);
    expect(isBlankNote('<p>1 < 2</p>')).toBe(false);
  });
});
