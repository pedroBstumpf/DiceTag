import { describe, expect, it } from 'vitest';
import { undoKeyOf } from './undo-keys';

const key = (k: string, mods: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key: k, ...mods });

describe('undoKeyOf', () => {
  it('Ctrl+Z desfaz; Ctrl+Y e Ctrl+Shift+Z refazem (Cmd no Mac)', () => {
    expect(undoKeyOf(key('z', { ctrlKey: true }))).toBe('undo');
    expect(undoKeyOf(key('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo');
    expect(undoKeyOf(key('y', { ctrlKey: true }))).toBe('redo');
    expect(undoKeyOf(key('z', { metaKey: true }))).toBe('undo');
  });

  it('sem Ctrl, com Alt ou outra tecla: nada', () => {
    expect(undoKeyOf(key('z'))).toBeNull();
    expect(undoKeyOf(key('z', { ctrlKey: true, altKey: true }))).toBeNull();
    expect(undoKeyOf(key('c', { ctrlKey: true }))).toBeNull();
  });
});
