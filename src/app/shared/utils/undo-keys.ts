import { Injector, afterNextRender } from '@angular/core';

/**
 * Teclas de desfazer e refazer de um painel com histórico próprio (a ficha, issue #93).
 *
 * - Ctrl+Z desfaz; Ctrl+Y ou Ctrl+Shift+Z refaz (Cmd no Mac).
 * - A tecla para no painel (`stopPropagation`): o desfazer do mapa, escutado na `window`, não a recebe.
 * - Num campo de texto, o campo perde o foco antes (as fichas gravam o texto digitado ao sair do
 *   campo: o que estava sendo digitado vira um passo) e o desfazer roda depois da tela atualizar,
 *   para o campo mostrar o valor desfeito; depois, o foco volta ao campo.
 * - Editor rico (Tiptap, `contenteditable`) tem desfazer próprio: a tecla segue para ele.
 */

/** Ação pedida pela tecla (null = não é desfazer nem refazer). */
export function undoKeyOf(event: KeyboardEvent): 'undo' | 'redo' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'y') return 'redo';
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  return null;
}

/** Trata Ctrl+Z / Ctrl+Y no painel: chama `undo` ou `redo` (ver o cabeçalho do arquivo). */
export function handleUndoKeys(event: KeyboardEvent, injector: Injector, undo: () => void, redo: () => void): void {
  const action = undoKeyOf(event);
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (!action || target?.isContentEditable) return;
  event.preventDefault();
  event.stopPropagation();
  const run = action === 'undo' ? undo : redo;
  const field = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target : null;
  if (!field) {
    run();
    return;
  }
  field.blur();
  afterNextRender(
    () => {
      run();
      field.focus();
    },
    { injector },
  );
}
