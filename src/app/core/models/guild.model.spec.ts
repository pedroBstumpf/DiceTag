import { GUILD_STATUS_BARS, defaultGuild, guildAsSheet, guildBlobIds, guildFieldsOf, guildValue, normalizeGuild, withGuildBars } from './guild.model';

describe('guild.model', () => {
  it('guilda sem dados abre com 3 temas, 5 barras 24/24, 3 pesquisas e as páginas fixas', () => {
    const g = normalizeGuild(undefined);
    expect(g.themes).toHaveLength(3);
    expect(g.themes[0].flaw).toEqual({ id: 'flaw-1', text: '', level: -1 });
    expect(g.bars.map((b) => b.id)).toEqual(GUILD_STATUS_BARS.map((b) => b.id));
    expect(g.bars.every((b) => b.value === 24 && b.max === 24)).toBe(true);
    expect(g.researches).toHaveLength(3);
    expect(g.notes.map((p) => p.id)).toEqual(['background', 'journal']);
    expect(g.hierarchy).toEqual([]);
    expect(g.inventory).toEqual([]);
    expect(g.eiros).toBe(0);
  });

  it('guarda valor e máximo salvos das barras e completa o que falta', () => {
    const bars = withGuildBars([{ id: 'guild-wealth', label: 'x', value: 3, max: 10, color: '#000' }]);
    expect(bars).toHaveLength(5);
    const wealth = bars.find((b: { id: string }) => b.id === 'guild-wealth');
    expect(wealth).toEqual({ id: 'guild-wealth', label: 'Riqueza', color: '#a855f7', value: 3, max: 10 });
  });

  it('tema salvo sem defeito ou objetivo recebe os padrões', () => {
    const g = normalizeGuild({ themes: [{ id: 'theme-1', name: 'Comércio', tags: [] } as never] });
    expect(g.themes[0].name).toBe('Comércio');
    expect(g.themes[0].flaw.level).toBe(-1);
    expect(g.themes[0].goalProgress).toBe(0);
  });

  it('cada nível vale 2', () => {
    expect(guildValue(1)).toBe(2);
    expect(guildValue(6)).toBe(12);
    expect(guildValue(-3)).toBe(-6);
  });

  it('vista como ficha: níveis dobrados, defeito sem texto fora, pesquisas como estudos', () => {
    const g = defaultGuild();
    g.themes[0].tags = [{ id: 'a', text: 'Frota', level: 3 }];
    g.themes[0].flaw = { id: 'flaw-1', text: 'Dívidas', level: -2 };
    g.researches[0] = { id: 'study-1', text: 'Estaleiro', sa: 1, sn: 4 };
    const sheet = guildAsSheet(g);
    expect(sheet.themes[0].tags).toEqual([{ id: 'a', text: 'Frota', level: 6 }]);
    expect(sheet.themes[0].flaws).toEqual([{ id: 'flaw-1', text: 'Dívidas', level: -4 }]);
    expect(sheet.themes[1].flaws).toEqual([]);
    expect(sheet.studies[0]).toEqual({ id: 'study-1', text: 'Estaleiro', sa: 1, sn: 4 });
    expect(sheet.race).toBe('');
    expect(sheet.labels).toEqual([]);
  });

  it('gravações das peças comuns voltam para a guilda (estudos = pesquisas; o resto da ficha é ignorado)', () => {
    const studies = [{ id: 'study-1', text: 'Muralha', sa: 2, sn: 5 }];
    expect(guildFieldsOf({ inventory: [], notes: [], eiros: 3, relations: [], studies, labels: ['x'], race: 'y' })).toEqual({
      inventory: [],
      notes: [],
      eiros: 3,
      relations: [],
      researches: studies,
    });
    expect(guildFieldsOf({ themes: [] })).toEqual({});
  });

  it('imagens da guilda: a dela, as do inventário e as dos cards de imagem', () => {
    const g = normalizeGuild({
      blobId: 'logo',
      inventory: [{ id: 'i', itemId: 'x', blobId: 'espada' }],
      hierarchy: [{ id: 'r', title: 'Rei', members: [{ id: 'm1', blobId: 'retrato' }, { id: 'm2', entryId: 'heroi' }] }],
    });
    expect(guildBlobIds(g).sort()).toEqual(['espada', 'logo', 'retrato']);
  });
});
