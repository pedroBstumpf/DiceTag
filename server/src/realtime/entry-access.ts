import { canEdit, isGuildMember, ownsCharacter, type TableEntry, type TableState, type Viewer } from '../domain';

/**
 * Quem edita cada ficha/arquivo da mesa no servidor. Fica num arquivo próprio porque é usado pelas
 * regras dos comandos (`command-rules.ts`), pela projeção (`projection.ts`) e pelas rolagens: assim a
 * projeção não depende das regras, e as regras podem usar a projeção sem import circular.
 */

/**
 * A conta pode editar esta ficha/arquivo? Mestre: tudo. Jogador: o próprio personagem (ou um
 * sem dono), o NPC que o mestre deixou ele controlar e as ações dessas fichas. Mais restrito que
 * o `canEdit` local, onde personagens ficam livres para qualquer jogador (só havia uma pessoa).
 */
export function canEditEntry(state: TableState, entry: TableEntry | undefined, viewer: Viewer, depth = 0): boolean {
  if (!entry) return false;
  if (viewer.role === 'gm') return true;
  switch (entry.kind) {
    case 'character':
      return ownsCharacter(entry, viewer);
    case 'npc':
      return canEdit(entry, viewer);
    case 'guild':
      // Guilda: os membros que o mestre escolheu
      return isGuildMember(entry, viewer);
    case 'automation': {
      // Ação de jogador: a ficha dona precisa ser dele (ação sem dono = do mestre)
      const owner = entry.ownerEntryId ? state.entries.find((e) => e.id === entry.ownerEntryId) : undefined;
      return depth < 2 && canEditEntry(state, owner, viewer, depth + 1);
    }
    default:
      return false;
  }
}
