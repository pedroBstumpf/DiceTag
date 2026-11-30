import { TYPING_NOTICE_MS, canNotifyTyping, typingText } from './typing';

describe('aviso "digitando"', () => {
  it('avisa na primeira tecla e depois só a cada TYPING_NOTICE_MS', () => {
    expect(canNotifyTyping(undefined, 1000)).toBe(true);
    expect(canNotifyTyping(1000, 1000 + TYPING_NOTICE_MS - 1)).toBe(false);
    expect(canNotifyTyping(1000, 1000 + TYPING_NOTICE_MS)).toBe(true);
  });

  it('texto com uma, duas ou mais pessoas', () => {
    expect(typingText([], 'digitando')).toBe('');
    expect(typingText(['Ana'], 'digitando')).toBe('Ana está digitando…');
    expect(typingText(['Ana', 'Bruno'], 'digitando')).toBe('Ana e Bruno estão digitando…');
    expect(typingText(['Ana', 'Bruno', 'Caio', 'Duda'], 'editando esta ficha')).toBe('Ana, Bruno e mais 2 estão editando esta ficha…');
  });
});
