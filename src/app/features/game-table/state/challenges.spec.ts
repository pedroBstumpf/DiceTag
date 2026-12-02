import { ChallengeBar, TableState } from '../../../core/models/table-session.model';
import { addChallenge, clampChallenge, progressAfterClick, removeChallenge, updateChallenge, validChallenges } from './challenges';
import { applyCommand } from './commands';
import { normalizeState } from './table-state';
import { inverseOf } from './undo';

const bar = (patch: Partial<ChallengeBar> = {}): ChallengeBar => ({
  id: 'c',
  title: 'Fuga',
  level: 8,
  progress: 0,
  characterIds: [],
  x: 0.3,
  y: 0.1,
  width: 0.4,
  ...patch,
});
const table = (): TableState => ({ scenes: [{ id: 'a', name: 'A', gridSize: 70, showGrid: true }], activeSceneId: 'a', entries: [] });
const challengesOf = (s: TableState) => s.scenes[0].challenges ?? [];

describe('Barras de Desafio', () => {
  it('cria, altera e remove a barra da cena', () => {
    let s = addChallenge(table(), { sceneId: 'a', challenge: bar() });
    expect(challengesOf(s)).toEqual([bar()]);
    s = updateChallenge(s, { sceneId: 'a', challengeId: 'c', patch: { progress: 3, characterIds: ['pc'] } });
    expect(challengesOf(s)[0]).toMatchObject({ progress: 3, characterIds: ['pc'], title: 'Fuga' });
    s = removeChallenge(s, { sceneId: 'a', challengeId: 'c' });
    expect(challengesOf(s)).toEqual([]);
  });

  it('sem efeito devolve o mesmo estado (cena ou barra inexistente, id repetido)', () => {
    const s = addChallenge(table(), { sceneId: 'a', challenge: bar() });
    expect(addChallenge(s, { sceneId: 'a', challenge: bar({ title: 'Outra' }) })).toBe(s);
    expect(addChallenge(s, { sceneId: 'x', challenge: bar({ id: 'd' }) })).toBe(s);
    expect(updateChallenge(s, { sceneId: 'a', challengeId: 'x', patch: { level: 10 } })).toBe(s);
    expect(removeChallenge(s, { sceneId: 'a', challengeId: 'x' })).toBe(s);
  });

  it('nível fica entre 4 e 24 e o avanço nunca passa do nível', () => {
    expect(clampChallenge(bar({ level: 2 })).level).toBe(4);
    expect(clampChallenge(bar({ level: 30 })).level).toBe(24);
    let s = addChallenge(table(), { sceneId: 'a', challenge: bar({ level: 12, progress: 10 }) });
    s = updateChallenge(s, { sceneId: 'a', challengeId: 'c', patch: { level: 6 } });
    expect(challengesOf(s)[0]).toMatchObject({ level: 6, progress: 6 });
    expect(clampChallenge(bar({ progress: -3 })).progress).toBe(0);
  });

  it('a barra fica dentro da tela', () => {
    expect(clampChallenge(bar({ width: 0.01 })).width).toBeGreaterThanOrEqual(0.18);
    expect(clampChallenge(bar({ width: 2 })).width).toBe(1);
    expect(clampChallenge(bar({ x: 0.9, width: 0.4 })).x).toBeCloseTo(0.6);
    expect(clampChallenge(bar({ x: -1, y: 5 }))).toMatchObject({ x: 0, y: 1 });
  });

  it('ao abrir, barras estragadas (sem id, nível ou posição) são descartadas e as outras ficam nos limites', () => {
    const broken = [{ id: 'x' }, null, 'lixo', bar({ id: '' }), bar({ id: 'n', level: Number.NaN })];
    const list = validChallenges([bar(), ...broken, bar({ id: 'd', level: 40 })] as unknown as ChallengeBar[]);
    expect(list.map((c) => c.id)).toEqual(['c', 'd']);
    expect(list[1].level).toBe(24);
    expect(validChallenges(undefined)).toEqual([]);

    const old = table();
    old.scenes[0].challenges = [bar(), { id: 'x' } as ChallengeBar];
    expect(challengesOf(normalizeState(old))).toEqual([bar()]);
    // Cena sem barras continua sem o campo
    expect('challenges' in normalizeState(table()).scenes[0]).toBe(false);
  });

  it('clicar num losango marca até ele; clicar no último aceso desmarca só ele', () => {
    expect(progressAfterClick(0, 4)).toBe(5);
    expect(progressAfterClick(5, 4)).toBe(4);
    expect(progressAfterClick(5, 1)).toBe(2);
  });

  it('Ctrl+Z: criar, alterar e remover voltam atrás', () => {
    const before = addChallenge(table(), { sceneId: 'a', challenge: bar() });
    const cases = [
      { type: 'addChallenge', payload: { sceneId: 'a', challenge: bar({ id: 'd' }) } },
      { type: 'updateChallenge', payload: { sceneId: 'a', challengeId: 'c', patch: { progress: 4, x: 0.5 } } },
      { type: 'removeChallenge', payload: { sceneId: 'a', challengeId: 'c' } },
    ] as const;
    for (const command of cases) {
      const inverse = inverseOf(before, command);
      expect(inverse).not.toBeNull();
      const after = applyCommand(before, command);
      expect(inverse!.reduce(applyCommand, after)).toEqual(before);
    }
  });
});
