/**
 * "Mostrar aos jogadores" (mesa online): o mestre abre uma janela na tela de todos os jogadores,
 * em só leitura. É o mesmo mecanismo do "mostrar na transmissão" (Modo Streamer), com outro
 * destino: aqui ficam as partes puras usadas pela tela e pelo servidor (a lista do que está sendo
 * mostrado). O servidor guarda a lista na sala (passageira) e libera na projeção só a parte mostrada.
 *
 * Qualquer janela pode ser mostrada; hoje só as fichas da mesa levam `sheetId` (o servidor
 * entrega a ficha ao jogador). Itens do mundo, documentos e mapas entram depois.
 */

/** Parte da ficha mostrada (sem parte = a janela inteira). */
export type PresentedPart = 'sheet' | 'inventory';

/** Uma janela que o mestre está mostrando aos jogadores. */
export interface Presentation {
  /** Id da janela (o mesmo do `WindowManagerService`: o jogador abre esta janela). */
  id: string;
  /** Ficha da mesa que a janela exibe (personagem, NPC, `npc:<token>`, guilda). */
  sheetId?: string;
  part?: PresentedPart;
}

/** Pedido do mestre: começar (`active`) ou parar de mostrar a janela `id`. */
export interface PresentationChange extends Presentation {
  active: boolean;
}

/** Quantas janelas podem estar sendo mostradas ao mesmo tempo (a mais antiga sai). */
export const MAX_PRESENTED = 8;

/**
 * Lista depois do pedido: mostrar vai para o fim (a do mesmo id é trocada); parar tira.
 * Parar o que não estava sendo mostrado devolve a mesma lista.
 */
export function updatePresented(list: readonly Presentation[], change: PresentationChange): Presentation[] {
  const others = list.filter((p) => p.id !== change.id);
  if (!change.active) return others.length === list.length ? (list as Presentation[]) : others;
  const { id, sheetId, part } = change;
  const next: Presentation = { id, ...(sheetId && { sheetId }), ...(part && { part }) };
  return [...others, next].slice(-MAX_PRESENTED);
}

/** Partes da ficha `sheetId` que estão sendo mostradas (null = a ficha não está sendo mostrada). */
export function presentedPart(list: readonly Presentation[], sheetId: string): { sheet: boolean; inventory: boolean } | null {
  const shown = list.filter((p) => p.sheetId === sheetId);
  if (!shown.length) return null;
  return {
    sheet: shown.some((p) => p.part !== 'inventory'),
    inventory: shown.some((p) => p.part !== 'sheet'),
  };
}
