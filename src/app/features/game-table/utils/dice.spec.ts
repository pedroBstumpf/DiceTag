import {
  characterModifier,
  effectiveModifier,
  finalPower,
  formatModifier,
  powerModifier,
  formatRoll,
  itemModifier,
  clampSpirit,
  manaCost,
  maxSpirit,
  quickModifier,
  rollDice,
  rollOutcome,
  rollUsesTags,
  studyGain,
  trainStudy,
  usesMagic,
} from './dice';

describe('Aspectos mágicos: Custo de Espírito', () => {
  it('o Custo fica entre 1 e o modificador total (sem escolha = 1)', () => {
    expect(clampSpirit(undefined, 7)).toBe(1);
    expect(clampSpirit(4, 7)).toBe(4);
    expect(clampSpirit(9, 7)).toBe(7);
    expect(clampSpirit(0, 7)).toBe(1);
    // Modificador 0 ou negativo: ainda gasta 1
    expect(maxSpirit(-2)).toBe(1);
    expect(clampSpirit(5, -2)).toBe(1);
  });

  it('o Aspecto mágico soma o nível e a rolagem gasta o Custo escolhido', () => {
    const magic = new Set(['fogo']);
    const levels = new Map([['fogo', 5], ['esgrima', 3]]);
    const roll = { dice: '2d12' as const, modifier: 1, attributes: ['fogo', 'esgrima'], spirit: 6 };
    expect(effectiveModifier(roll, levels)).toBe(1 + 5 + 3);
    expect(usesMagic(roll, magic)).toBe(true);
    expect(manaCost(roll, levels, magic)).toBe(6);
    // Acima do modificador total (9): fica no máximo
    expect(manaCost({ ...roll, spirit: 20 }, levels, magic)).toBe(9);
    // Sem Aspecto mágico não gasta; 3d6 não usa tags
    expect(manaCost({ ...roll, attributes: ['esgrima'] }, levels, magic)).toBe(0);
    expect(manaCost({ ...roll, dice: '3d6' }, levels, magic)).toBe(0);
  });
});

/** Random que devolve os valores na ordem (para dados previsíveis). */
function sequence(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe('rollOutcome', () => {
  it('2d12: faixas de falha crítica a sucesso crítico', () => {
    expect(rollOutcome('2d12', -1)).toBe('critical-failure');
    expect(rollOutcome('2d12', 0)).toBe('failure');
    expect(rollOutcome('2d12', 11)).toBe('failure');
    expect(rollOutcome('2d12', 12)).toBe('partial');
    expect(rollOutcome('2d12', 17)).toBe('partial');
    expect(rollOutcome('2d12', 18)).toBe('success');
    expect(rollOutcome('2d12', 23)).toBe('success');
    expect(rollOutcome('2d12', 24)).toBe('critical-success');
    expect(rollOutcome('2d12', 30)).toBe('critical-success');
  });

  it('4d12 (guilda): as mesmas faixas do 2d12, em dobro', () => {
    expect(rollOutcome('4d12', -1)).toBe('critical-failure');
    expect(rollOutcome('4d12', 23)).toBe('failure');
    expect(rollOutcome('4d12', 24)).toBe('partial');
    expect(rollOutcome('4d12', 35)).toBe('partial');
    expect(rollOutcome('4d12', 36)).toBe('success');
    expect(rollOutcome('4d12', 47)).toBe('success');
    expect(rollOutcome('4d12', 48)).toBe('critical-success');
  });

  it('4d12: quatro dados, usa as etiquetas, tem Poder Final e treina como o 2d12', () => {
    const r = rollDice({ dice: '4d12', modifier: 2, attributes: ['frota'] }, sequence(0.999), new Map([['frota', 6]]));
    expect(r.rolls).toEqual([12, 12, 12, 12]);
    expect(r.total).toBe(56);
    expect(rollUsesTags('4d12')).toBe(true);
    expect(finalPower({ dice: '4d12', outcome: 'success', modifier: 8 })).toBe(8);
    // Falha no 4d12 pode passar de 12 no total e não treina
    expect(studyGain(20, 'failure')).toBe(0);
    expect(studyGain(30, 'partial')).toBe(1);
  });

  it('3d6: azar, neutro e sorte (inclusive fora de 3–18 com modificador)', () => {
    expect(rollOutcome('3d6', 1)).toBe('bad-luck');
    expect(rollOutcome('3d6', 9)).toBe('bad-luck');
    expect(rollOutcome('3d6', 10)).toBe('neutral');
    expect(rollOutcome('3d6', 12)).toBe('neutral');
    expect(rollOutcome('3d6', 13)).toBe('good-luck');
    expect(rollOutcome('3d6', 21)).toBe('good-luck');
  });
});

describe('rollDice', () => {
  it('rola a quantidade certa de dados e soma o modificador', () => {
    // 0 → 1; 0.999 → face máxima
    const r = rollDice({ dice: '2d12', modifier: 3 }, sequence(0, 0.999));
    expect(r.rolls).toEqual([1, 12]);
    expect(r.total).toBe(16);
    expect(r.outcome).toBe('partial');
  });

  it('3d6 usa três dados de seis faces', () => {
    const r = rollDice({ dice: '3d6', modifier: -2 }, sequence(0.999));
    expect(r.rolls).toEqual([6, 6, 6]);
    expect(r.total).toBe(16);
    expect(r.outcome).toBe('good-luck');
  });

  it('dados ficam sempre entre 1 e o número de faces', () => {
    for (let i = 0; i < 200; i++) {
      for (const d of rollDice({ dice: '2d12', modifier: 0 }).rolls) {
        expect(d).toBeGreaterThanOrEqual(1);
        expect(d).toBeLessThanOrEqual(12);
      }
    }
  });
});

describe('formatação', () => {
  it('modificador e fórmula', () => {
    expect(formatModifier(0)).toBe('');
    expect(formatModifier(4)).toBe('+4');
    expect(formatModifier(-2)).toBe('−2');
    expect(formatRoll({ dice: '3d6', modifier: 1 })).toBe('3d6+1');
  });
});

describe('tags do personagem no modificador', () => {
  const levels = new Map([
    ['esgrima', 3],
    ['medo', -2],
  ]);

  it('soma o nível atual das tags ligadas (defeitos subtraem)', () => {
    const roll = { dice: '2d12' as const, modifier: 1, attributes: ['esgrima', 'medo'] };
    expect(effectiveModifier(roll, levels)).toBe(2);
    expect(formatRoll(roll, levels)).toBe('2d12+2');
  });

  it('tag removida vale 0; subir a tag muda o modificador', () => {
    const roll = { dice: '2d12' as const, modifier: 0, attributes: ['esgrima', 'apagada'] };
    expect(effectiveModifier(roll, levels)).toBe(3);
    expect(effectiveModifier(roll, new Map([['esgrima', 5]]))).toBe(5);
  });

  it('rollDice usa o modificador efetivo', () => {
    const r = rollDice({ dice: '2d12', modifier: 0, attributes: ['esgrima'] }, sequence(0), levels);
    expect(r.modifier).toBe(3);
    expect(r.total).toBe(5);
  });

  it('3d6 ignora as tags ligadas: vale só o modificador fixo', () => {
    const roll = { dice: '3d6' as const, modifier: 1, attributes: ['esgrima', 'medo', 'item:espada:afiada'] };
    const withItem = new Map([...levels, ['item:espada:afiada', 2]]);
    expect(rollUsesTags('3d6')).toBe(false);
    expect(rollUsesTags('2d12')).toBe(true);
    expect(effectiveModifier(roll, withItem)).toBe(1);
    expect(itemModifier(roll, withItem)).toBe(0);
    expect(formatRoll(roll, withItem)).toBe('3d6+1');
    const r = rollDice(roll, sequence(0), withItem);
    expect(r.modifier).toBe(1);
    expect(r.itemModifier).toBe(0);
    expect(r.total).toBe(3 + 1);
  });
});

describe('rolagem básica (quickModifier)', () => {
  it('soma o fixo, as tags dos temas (defeitos negativos) e as etiquetas como bônus ou penalidade', () => {
    expect(quickModifier(1, [2, -1], [{ level: 2, sign: -1 }, { sign: 1 }])).toBe(1 + 2 - 1 - 2 + 1);
  });

  it('sem nada escolhido vale só o fixo; etiqueta sem nível (ou 0) vale 1', () => {
    expect(quickModifier(-3, [], [])).toBe(-3);
    expect(quickModifier(0, [], [{ level: 0, sign: -1 }])).toBe(-1);
  });
});

describe('etiquetas de itens nas ações (bônus ou penalidade)', () => {
  const levels = new Map([
    ['esgrima', 3],
    ['item:espada:afiada', 2],
    ['item:escudo:pesado', 1],
  ]);

  const attributes = ['esgrima', 'item:espada:afiada', '-item:escudo:pesado'];

  it('por padrão os itens aparecem (itemModifier) mas não somam ao total', () => {
    const roll = { dice: '2d12' as const, modifier: 1, attributes };
    expect(effectiveModifier(roll, levels)).toBe(1 + 3);
    expect(itemModifier(roll, levels)).toBe(2 - 1);
    expect(formatRoll(roll, levels)).toBe('2d12+4');
    const r = rollDice(roll, () => 0, levels);
    expect(r).toMatchObject({ modifier: 4, itemModifier: 1, itemsAdded: false, total: 2 + 4 });
  });

  it('com addItems, a etiqueta de item soma (e com "-" subtrai) o nível', () => {
    const roll = { dice: '2d12' as const, modifier: 1, attributes, addItems: true };
    expect(effectiveModifier(roll, levels)).toBe(1 + 3 + 2 - 1);
    const r = rollDice(roll, () => 0, levels);
    expect(r).toMatchObject({ modifier: 5, itemModifier: 1, itemsAdded: true, total: 2 + 5 });
  });

  it('modificador do personagem no chat: rolagens antigas descontam os itens, as novas sem itens somados não', () => {
    expect(characterModifier({ modifier: 5, itemModifier: 1 })).toBe(4);
    expect(characterModifier({ modifier: 5, itemModifier: 1, itemsAdded: true })).toBe(4);
    expect(characterModifier({ modifier: 4, itemModifier: 1, itemsAdded: false })).toBe(4);
    expect(characterModifier({ modifier: 3 })).toBe(3);
  });
});

describe('Poder Final', () => {
  it('ajusta o modificador da rolagem pelo resultado', () => {
    expect(powerModifier(5, 'failure')).toBe(1);
    expect(powerModifier(5, 'partial')).toBe(3); // metade, arredondada para cima
    expect(powerModifier(4, 'partial')).toBe(2);
    expect(powerModifier(5, 'success')).toBe(5);
    expect(powerModifier(5, 'critical-success')).toBe(10);
  });

  it('falha crítica: o modificador fica negativo, nunca abaixo de −2', () => {
    expect(powerModifier(1, 'critical-failure')).toBe(-1);
    expect(powerModifier(5, 'critical-failure')).toBe(-2);
    expect(powerModifier(-5, 'critical-failure')).toBe(-2);
  });

  it('modificador 0: valor fixo por resultado (−2, 0, 1, 2, 4)', () => {
    expect(powerModifier(0, 'critical-failure')).toBe(-2);
    expect(Object.is(powerModifier(0, 'failure'), 0)).toBe(true);
    expect(powerModifier(0, 'partial')).toBe(1);
    expect(powerModifier(0, 'success')).toBe(2);
    expect(powerModifier(0, 'critical-success')).toBe(4);
  });

  it('personagem + itens = 0: vale a tabela fixa', () => {
    // Personagem +2 e item −2 fora do total: modifier guarda só o personagem (2)
    const roll = { dice: '2d12', modifier: 2, itemModifier: -2, itemsAdded: false } as const;
    expect(finalPower({ ...roll, outcome: 'success' })).toBe(2);
    expect(finalPower({ ...roll, outcome: 'critical-success' })).toBe(4);
    expect(finalPower({ ...roll, outcome: 'failure' })).toBe(0);
  });

  it('modificador negativo no sucesso parcial também arredonda para cima, sem −0', () => {
    expect(powerModifier(-3, 'partial')).toBe(-1);
    expect(Object.is(powerModifier(-1, 'partial'), 0)).toBe(true);
  });

  it('os itens somam ao modificador ANTES do ajuste pelo resultado, tenham ou não entrado no total', () => {
    // Personagem 4 + item 2 = 6, ajustado pelo resultado
    const out = { dice: '2d12', modifier: 4, itemModifier: 2, itemsAdded: false } as const;
    expect(finalPower({ ...out, outcome: 'success' })).toBe(6);
    expect(finalPower({ ...out, outcome: 'critical-success' })).toBe(12); // (4 + 2) × 2
    expect(finalPower({ ...out, outcome: 'partial' })).toBe(3); // metade de 6
    expect(finalPower({ ...out, outcome: 'failure' })).toBe(1); // falha: 1, mesmo com itens
    expect(finalPower({ ...out, outcome: 'critical-failure' })).toBe(-2);
    // No total: modifier já guarda personagem + itens (6); o resultado é o mesmo
    const added = { ...out, modifier: 6, itemsAdded: true } as const;
    expect(finalPower({ ...added, outcome: 'critical-success' })).toBe(12);
    expect(finalPower({ ...added, outcome: 'failure' })).toBe(1);
    // Rolagens antigas (sem itemsAdded) somavam os itens em modifier
    expect(finalPower({ dice: '2d12', outcome: 'critical-success', modifier: 6, itemModifier: 2 })).toBe(12);
    // Personagem 0 + item 3: o modificador é 3, não vale a tabela do 0
    expect(finalPower({ dice: '2d12', outcome: 'critical-success', modifier: 0, itemModifier: 3, itemsAdded: false })).toBe(6);
  });

  it('só existe no 2d12', () => {
    expect(finalPower({ dice: '3d6', outcome: 'neutral', modifier: 2 })).toBeNull();
  });
});

describe('estudos e treinos', () => {
  it('12+ soma 1 SA, sucesso crítico soma 2, abaixo de 12 nada', () => {
    expect(studyGain(11, 'failure')).toBe(0);
    expect(studyGain(12, 'partial')).toBe(1);
    expect(studyGain(25, 'critical-success')).toBe(2);
  });

  it('falha crítica tira 1 SA, sem deixar o SA negativo', () => {
    expect(studyGain(-1, 'critical-failure')).toBe(-1);
    const study = { id: 'study-1', text: 'Esgrima', sa: 3, sn: 4 };
    expect(trainStudy(study, -1)).toEqual({ study: { ...study, sa: 2 }, leveledUp: false });
    expect(trainStudy({ ...study, sa: 0 }, -1)).toEqual({ study: { ...study, sa: 0 }, leveledUp: false });
    // Quem já tinha alcançado o SN pode cair abaixo dele, sem "subir de nível" de novo
    expect(trainStudy({ ...study, sa: 4 }, -1)).toEqual({ study: { ...study, sa: 3 }, leveledUp: false });
  });

  it('rolagens de 3d6 não treinam (não usam etiquetas)', () => {
    expect(studyGain(13, 'good-luck')).toBe(0);
    expect(studyGain(12, 'neutral')).toBe(0);
    expect(studyGain(5, 'bad-luck')).toBe(0);
  });

  it('sobe de nível só ao alcançar o SN definido nesta rolagem', () => {
    const study = { id: 'study-1', text: 'Esgrima', sa: 3, sn: 4 };
    expect(trainStudy(study, 1)).toEqual({ study: { ...study, sa: 4 }, leveledUp: true });
    expect(trainStudy({ ...study, sa: 4 }, 1).leveledUp).toBe(false);
    expect(trainStudy({ ...study, sn: 0 }, 2).leveledUp).toBe(false);
    expect(trainStudy(study, 0)).toEqual({ study, leveledUp: false });
  });
});
