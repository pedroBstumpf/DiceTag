import { describe, expect, it } from 'vitest';
import { mergeItem } from './merge-item';

describe('mergeItem', () => {
  const base = { id: 'lobo', name: 'Lobo', updatedAt: 1, token: { size: 1, bars: [{ id: 'mana', value: 5 }] }, sheet: { notes: 'a', level: 1 } };

  it('campos mudados só de um lado: vale a mudança de cada lado', () => {
    const local = { ...base, name: 'Lobo Alfa', updatedAt: 3 };
    const remote = { ...base, token: { ...base.token, bars: [{ id: 'mana', value: 2 }] }, updatedAt: 2 };
    expect(mergeItem(base, local, remote)).toEqual({ ...base, name: 'Lobo Alfa', token: remote.token, updatedAt: 3 });
  });

  it('entra nos objetos: o mestre muda o tamanho e o servidor a Mana, no mesmo token', () => {
    const local = { ...base, token: { ...base.token, size: 2 } };
    const remote = { ...base, token: { ...base.token, bars: [{ id: 'mana', value: 2 }] } };
    expect(mergeItem(base, local, remote).token).toEqual({ size: 2, bars: [{ id: 'mana', value: 2 }] });
  });

  it('o mesmo campo mudado nos dois lados: vale o local (quem está editando)', () => {
    const local = { ...base, sheet: { ...base.sheet, notes: 'minha' } };
    const remote = { ...base, sheet: { ...base.sheet, notes: 'dele' } };
    expect(mergeItem(base, local, remote).sheet.notes).toBe('minha');
  });

  it('listas são um valor só (não se juntam item a item)', () => {
    const local = { ...base, token: { ...base.token, bars: [{ id: 'mana', value: 4 }] } };
    const remote = { ...base, token: { ...base.token, bars: [{ id: 'mana', value: 2 }, { id: 'vida', value: 9 }] } };
    expect(mergeItem(base, local, remote).token.bars).toEqual([{ id: 'mana', value: 4 }]);
  });

  it('campo apagado de um lado e intacto do outro: fica apagado; campo novo do outro lado entra', () => {
    const local: Record<string, unknown> = { ...base };
    delete local['sheet'];
    const remote = { ...base, extra: true };
    expect(mergeItem(base, local, remote)).toEqual({ id: 'lobo', name: 'Lobo', updatedAt: 1, token: base.token, extra: true });
  });

  it('sem mudança local: devolve o remoto', () => {
    const remote = { ...base, name: 'Outro' };
    expect(mergeItem(base, { ...base }, remote)).toEqual(remote);
  });
});
