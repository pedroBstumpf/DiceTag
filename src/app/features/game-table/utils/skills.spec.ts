import { Skill } from '../../../core/models/skill.model';
import { aspectSkills, skillModifiers, skillName, skillTextParts, slotUnlocked } from './skills';

const skill = (id: string): Skill => ({ id, name: id, level1: { effect: '', counter: '' }, level2: { effect: '', counter: '' } });

describe('Habilidades: textos e espaços', () => {
  it('nome é uma palavra só, sem espaços, até 40 letras', () => {
    expect(skillName(' Golpe Duplo ')).toBe('GolpeDuplo');
    expect(skillName('a\tb\nc')).toBe('abc');
    expect(skillName('x'.repeat(50))).toHaveLength(40);
  });

  it('lê os modificadores escritos com @ (soma, subtração, multiplicação e divisão)', () => {
    expect(skillModifiers('a @+2 b @x3 @/2 @−1 @abc @*4 @÷5 @-6 @×7')).toEqual([
      { op: '+', value: 2 },
      { op: '×', value: 3 },
      { op: '÷', value: 2 },
      { op: '-', value: 1 },
      { op: '×', value: 4 },
      { op: '÷', value: 5 },
      { op: '-', value: 6 },
      { op: '×', value: 7 },
    ]);
    expect(skillModifiers('sem modificador @ solto e e-mail a@b.c')).toEqual([]);
  });

  it('divide o texto em pedaços, marcando os modificadores', () => {
    expect(skillTextParts('Golpe @+2 no escudo')).toEqual([
      { text: 'Golpe ' },
      { text: '+2', mod: { op: '+', value: 2 } },
      { text: ' no escudo' },
    ]);
    expect(skillTextParts('@x1,5')).toEqual([{ text: '×1,5', mod: { op: '×', value: 1.5 } }]);
    expect(skillTextParts('')).toEqual([]);
  });

  it('Habilidades do Aspecto: a mesma nos dois espaços vale Nível 2; id sumido é ignorado', () => {
    const list = [skill('a'), skill('b')];
    expect(aspectSkills({ skills: ['a', 'a'] }, list)).toEqual([{ skill: list[0], level: 2 }]);
    expect(aspectSkills({ skills: ['a', 'b'] }, list)).toEqual([
      { skill: list[0], level: 1 },
      { skill: list[1], level: 1 },
    ]);
    expect(aspectSkills({ skills: [null, 'b'] }, list)).toEqual([{ skill: list[1], level: 1 }]);
    expect(aspectSkills({ skills: ['sumiu', 'b'] }, list)).toEqual([{ skill: list[1], level: 1 }]);
    expect(aspectSkills({}, list)).toEqual([]);
  });

  it('espaço liberado ao jogador pelo nível do Aspecto (3 e 6)', () => {
    expect(slotUnlocked(2, 0)).toBe(false);
    expect(slotUnlocked(3, 0)).toBe(true);
    expect(slotUnlocked(5, 1)).toBe(false);
    expect(slotUnlocked(6, 1)).toBe(true);
  });
});
