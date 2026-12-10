import { Scene, TableState } from '../../../core/models/table-session.model';
import { byLayer, layerOf, setDropLayer, setTokenLayer, withLayer } from './layers';

const scene = (extra: Partial<Scene> = {}): Scene => ({ id: 's', name: 's', gridSize: 70, showGrid: true, ...extra });
const table = (sc: Scene): TableState => ({ scenes: [sc], activeSceneId: sc.id, entries: [] });
const withObjects = () =>
  table(
    scene({
      tokens: [
        { id: 't', entryId: 'pc', x: 0, y: 0 },
        { id: 'u', entryId: 'pc', x: 0, y: 0, layer: 'map' },
      ],
      drops: [{ id: 'd', x: 0, y: 0, item: { id: 'i', itemId: 'x' } }],
    }),
  );

describe('camadas: leitura e gravação', () => {
  it('sem campo é a camada Tokens (dados de antes da feature)', () => {
    expect(layerOf({})).toBe('tokens');
    expect(layerOf({ layer: 'gm' })).toBe('gm');
    expect(layerOf({ layer: 'map' })).toBe('map');
  });

  it('Tokens tira o campo; Mapa e Mestre o gravam', () => {
    const back = withLayer({ id: 'a', layer: 'map' as const }, 'tokens');
    expect(back).toEqual({ id: 'a' });
    expect('layer' in back).toBe(false);
    expect(withLayer<{ id: string; layer?: 'map' | 'gm' }>({ id: 'a' }, 'gm')).toEqual({ id: 'a', layer: 'gm' });
  });

  it('separa por camada mantendo a ordem', () => {
    const items = [{ n: 1, layer: 'map' as const }, { n: 2 }, { n: 3, layer: 'gm' as const }, { n: 4 }];
    const split = byLayer(items, layerOf);
    expect(split.map.map((i) => i.n)).toEqual([1]);
    expect(split.tokens.map((i) => i.n)).toEqual([2, 4]);
    expect(split.gm.map((i) => i.n)).toEqual([3]);
  });
});

describe('camadas: comandos', () => {
  it('setTokenLayer muda só o token pedido; sem efeito devolve o mesmo estado', () => {
    const state = withObjects();
    const next = setTokenLayer(state, { placementId: 't', layer: 'gm' });
    expect(next.scenes[0].tokens).toEqual([
      { id: 't', entryId: 'pc', x: 0, y: 0, layer: 'gm' },
      { id: 'u', entryId: 'pc', x: 0, y: 0, layer: 'map' },
    ]);
    expect(setTokenLayer(state, { placementId: 't', layer: 'tokens' })).toBe(state);
    expect(setTokenLayer(state, { placementId: 'nada', layer: 'gm' })).toBe(state);
    expect(setTokenLayer(state, { placementId: 'u', layer: 'tokens' }).scenes[0].tokens?.[1]).toEqual({ id: 'u', entryId: 'pc', x: 0, y: 0 });
  });

  it('setDropLayer muda só o item pedido; sem efeito devolve o mesmo estado', () => {
    const state = withObjects();
    expect(setDropLayer(state, { dropId: 'd', layer: 'map' }).scenes[0].drops?.[0].layer).toBe('map');
    expect(setDropLayer(state, { dropId: 'd', layer: 'tokens' })).toBe(state);
    expect(setDropLayer(state, { dropId: 'nada', layer: 'gm' })).toBe(state);
  });
});
