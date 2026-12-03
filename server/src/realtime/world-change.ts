import { canSeeLoreItem, worldItemRefs, type TableState, type WorldItem } from '../domain';

/**
 * Um item do Worldbuild que mudou: como estava (`before`) e como ficou (`after`; null = excluído),
 * com a versão nova no banco (null = excluído). Montado por quem grava (rotas e sala).
 */
export interface WorldChange {
  id: string;
  version: number | null;
  before: WorldItem | null;
  after: WorldItem | null;
}

/**
 * A mudança pode alterar o que os jogadores desta mesa veem (aba Lore projetada, tokens, regras)?
 * Mesmos casos de `projectLore`, olhando o item antes e depois da mudança:
 * - Raças (todo jogador recebe o resumo delas);
 * - NPCs do bestiário usados na mesa e itens citados nos inventários e no chão;
 * - itens dentro de uma pasta revelada, em qualquer nível (entrando, saindo ou mudando lá dentro).
 *
 * `parentOf`: pasta acima de cada item no mundo já gravado (a mudança vale só para o próprio item).
 * Na dúvida, avisa: o aviso só faz o jogador buscar a Lore de novo.
 */
export function playersAffected(state: TableState, change: WorldChange, parentOf: (id: string) => string | null | undefined): boolean {
  const versions = [change.before, change.after].filter((i): i is WorldItem => !!i);
  if (!versions.length) return false;
  if (versions.some((i) => i.type === 'race')) return true;
  if (state.entries.some((e) => e.worldNpcId === change.id)) return true;
  if (worldItemRefs(state).includes(change.id)) return true;
  const revealed = new Set(state.lore?.revealed ?? []);
  if (!revealed.size) return false;
  // Pasta revelada vale para qualquer jogador: a conta não importa
  const player = { role: 'player' as const, userId: undefined };
  return versions.some((version) => canSeeLoreItem(revealed, (id) => (id === change.id ? version.parentId : parentOf(id)), change.id, false, player));
}
