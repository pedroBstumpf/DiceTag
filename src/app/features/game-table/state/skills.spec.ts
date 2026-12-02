import { Skill } from '../../../core/models/skill.model';
import { CharacterTheme, TableState } from '../../../core/models/table-session.model';
import { applyCommand } from './commands';
import { addSkill, removeSkill, skillSlotsChangeAllowed, updateSkill } from './skills';

const skill = (patch: Partial<Skill> = {}): Skill => ({
  id: 's1',
  name: 'Golpe',
  level1: { effect: 'Bate @+2', counter: 'Cai' },
  level2: { effect: 'Bate @x2', counter: 'Cai feio' },
  ...patch,
});
const table = (): TableState => ({ scenes: [], activeSceneId: null, entries: [] });

const theme = (tags: CharacterTheme['tags']): CharacterTheme => ({ id: 't', name: 'T', tags, flaws: [], goal: '', goalProgress: 0, goalAbandon: 0 });
const aspect = (level: number, skills?: (string | null)[]) => ({ id: 'a', text: 'Espada', level, ...(skills && { skills }) });

describe('Habilidades da mesa: comandos', () => {
  it('cria, altera por campo e remove', () => {
    let s = applyCommand(table(), { type: 'addSkill', payload: { skill: skill() } });
    expect(s.skills).toEqual([skill()]);
    s = updateSkill(s, { skillId: 's1', patch: { name: 'Golpe Duplo', level2: { effect: 'x', counter: 'y' } } });
    expect(s.skills?.[0]).toMatchObject({ name: 'GolpeDuplo', level1: skill().level1, level2: { effect: 'x', counter: 'y' } });
    s = removeSkill(s, { skillId: 's1' });
    expect(s.skills).toEqual([]);
  });

  it('o nome guardado nunca tem espaços', () => {
    const s = addSkill(table(), { skill: skill({ name: ' Fúria Sangrenta ' }) });
    expect(s.skills?.[0].name).toBe('FúriaSangrenta');
  });

  it('sem efeito devolve o mesmo estado', () => {
    const s = addSkill(table(), { skill: skill() });
    expect(addSkill(s, { skill: skill() })).toBe(s);
    expect(updateSkill(s, { skillId: 'x', patch: { name: 'A' } })).toBe(s);
    expect(removeSkill(s, { skillId: 'x' })).toBe(s);
  });
});

describe('Habilidades nos Aspectos: o que o jogador pode mudar', () => {
  const ids = new Set(['s1', 's2']);
  const check = (before: CharacterTheme['tags'], next: CharacterTheme['tags']) => skillSlotsChangeAllowed([theme(before)], [theme(next)], ids);

  it('preenche um espaço vazio com o Aspecto no nível certo', () => {
    expect(check([aspect(3)], [aspect(3, ['s1'])])).toBeNull();
    expect(check([aspect(6, ['s1'])], [aspect(6, ['s1', 's1'])])).toBeNull();
    expect(check([aspect(6, ['s1', null])], [aspect(6, ['s1', 's2'])])).toBeNull();
  });

  it('recusa espaço ainda trancado', () => {
    expect(check([aspect(2)], [aspect(2, ['s1'])])).toMatch(/nível 3/);
    expect(check([aspect(5, ['s1'])], [aspect(5, ['s1', 's2'])])).toMatch(/nível 6/);
  });

  it('recusa trocar ou tirar uma Habilidade escolhida', () => {
    expect(check([aspect(3, ['s1'])], [aspect(3, ['s2'])])).toMatch(/mestre/);
    expect(check([aspect(3, ['s1'])], [aspect(3, [null])])).toMatch(/mestre/);
    expect(check([aspect(3, ['s1'])], [aspect(3)])).toMatch(/mestre/);
  });

  it('recusa Habilidade que não existe na lista', () => {
    expect(check([aspect(3)], [aspect(3, ['sumiu'])])).toMatch(/não encontrada/);
  });

  it('espaço com uma Habilidade excluída conta como vazio (o jogador escolhe outra)', () => {
    // a ficha mostra o espaço vazio (o id ficou, mas a Habilidade saiu da lista): o jogador pode preenchê-lo
    expect(check([aspect(3, ['excluida'])], [aspect(3, ['s1'])])).toBeNull();
    // ...seguindo o nível que libera o espaço
    expect(check([aspect(2, ['excluida'])], [aspect(2, ['s1'])])).toMatch(/nível 3/);
  });

  it('Aspecto novo já com Habilidade: vale o nível dele; sem mudança nos espaços, passa', () => {
    expect(check([], [aspect(3, ['s1'])])).toBeNull();
    expect(check([], [aspect(1, ['s1'])])).toMatch(/nível 3/);
    expect(check([aspect(3, ['s1'])], [{ ...aspect(2, ['s1']), text: 'Outra' }])).toBeNull();
    // Tirar o Aspecto inteiro (com a Habilidade) é tirar o Aspecto, não a Habilidade
    expect(check([aspect(3, ['s1'])], [])).toBeNull();
  });
});
