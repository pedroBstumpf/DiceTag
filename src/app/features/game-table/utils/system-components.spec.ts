import { GAME_SYSTEM_COMPONENTS, GameSystemComponents, systemComponentsFor } from './system-components';

describe('Componentes de Sistema', () => {
  it('o mestre vê todos os componentes do Sistema Próprio', () => {
    const [own] = systemComponentsFor('gm');
    expect(own.name).toBe('Sistema Próprio');
    expect(own.components.map((c) => c.id)).toEqual(['skills', 'scene-tags', 'challenge']);
  });

  it('o jogador não vê os componentes só do mestre', () => {
    const [own] = systemComponentsFor('player');
    expect(own.components.map((c) => c.id)).toEqual(['skills', 'scene-tags']);
  });

  it('sistema sem componente para o papel fica de fora', () => {
    const systems: GameSystemComponents[] = [
      ...GAME_SYSTEM_COMPONENTS,
      { id: 'outro', name: 'Outro', components: [{ id: 'challenge', icon: 'x', label: 'Só mestre', gmOnly: true }] },
    ];
    expect(systemComponentsFor('player', systems).map((s) => s.id)).toEqual(['proprio']);
    expect(systemComponentsFor('gm', systems).map((s) => s.id)).toEqual(['proprio', 'outro']);
  });

  it('não altera a lista original', () => {
    systemComponentsFor('player');
    expect(GAME_SYSTEM_COMPONENTS[0].components).toHaveLength(3);
  });
});
