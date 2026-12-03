import { FULL_ACCESS, NO_ACCESS, presentedAccess } from './permissions';
import { MAX_PRESENTED, Presentation, presentedPart, updatePresented } from './presentation';

describe('mostrar aos jogadores: a lista', () => {
  const sheet = (id: string, part?: Presentation['part']): Presentation => ({ id, sheetId: id, ...(part && { part }) });

  it('acrescenta no fim, troca a do mesmo id e tira ao parar', () => {
    let list = updatePresented([], { id: 'a', active: true, sheetId: 'a' });
    list = updatePresented(list, { id: 'b', active: true, sheetId: 'b', part: 'inventory' });
    expect(list).toEqual([sheet('a'), sheet('b', 'inventory')]);
    list = updatePresented(list, { id: 'a', active: true, sheetId: 'a', part: 'sheet' });
    expect(list).toEqual([sheet('b', 'inventory'), sheet('a', 'sheet')]);
    expect(updatePresented(list, { id: 'b', active: false })).toEqual([sheet('a', 'sheet')]);
  });

  it(`guarda no máximo ${MAX_PRESENTED}: a mais antiga sai`, () => {
    let list: Presentation[] = [];
    for (let i = 0; i <= MAX_PRESENTED; i++) list = updatePresented(list, { id: `j${i}`, active: true });
    expect(list).toHaveLength(MAX_PRESENTED);
    expect(list[0].id).toBe('j1');
  });

  it('parar o que não está sendo mostrado devolve a mesma lista', () => {
    const list = [sheet('a')];
    expect(updatePresented(list, { id: 'x', active: false })).toBe(list);
  });

  it('parte mostrada da ficha: a da apresentação; sem parte = as duas', () => {
    const list = [sheet('a', 'inventory'), sheet('b')];
    expect(presentedPart(list, 'a')).toEqual({ sheet: false, inventory: true });
    expect(presentedPart(list, 'b')).toEqual({ sheet: true, inventory: true });
    expect(presentedPart(list, 'c')).toBeNull();
  });

  it('acesso: soma a leitura da parte mostrada, nunca libera a edição nem tira o que já tinha', () => {
    const list = [sheet('a', 'inventory')];
    expect(presentedAccess(NO_ACCESS, list, 'a')).toEqual({ edit: false, sheet: false, inventory: true });
    expect(presentedAccess(FULL_ACCESS, list, 'a')).toEqual(FULL_ACCESS);
    expect(presentedAccess(NO_ACCESS, list, 'outra')).toBe(NO_ACCESS);
  });
});
