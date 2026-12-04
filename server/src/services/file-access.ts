import type { AppContext } from '../context';
import { collectBlobIds, type WorldItem } from '../domain';
import type { RealtimeHub } from '../realtime/hub';
import { projectLore } from '../realtime/projection';
import type { StoredFile } from '../repositories/files';

/** Quanto tempo um conjunto calculado vale para liberar um arquivo que está nele. */
const CACHE_MS = 60_000;
/** Acima disso, as entradas vencidas saem do cache. */
const CACHE_MAX = 500;

/**
 * Quem pode baixar um arquivo (BACKEND_SECURITY.md §4.3: o jogador só recebe o que pode ver).
 *
 * O banco já recusa quem não participa da mesa ou do mundo do arquivo (`FilesRepository.findAccessible`).
 * Aqui, o jogador passa por mais uma conferência: só baixa o arquivo se ele aparece no que o servidor
 * já entrega a ele (estado projetado da mesa, com as fichas mostradas, e a aba Lore projetada). O mapa
 * de uma cena escondida ou a imagem de um NPC secreto não descem nem para quem adivinhar o id.
 * - quem enviou o arquivo e o mestre da mesa (ou de uma mesa do mundo do arquivo): sempre;
 * - jogador: o id está entre os arquivos citados no que ele recebe de alguma mesa dele que é a do
 *   arquivo ou se passa no mundo do arquivo.
 *
 * O conjunto de cada (mesa, conta) fica num cache curto. Um id que não está nele faz o cálculo de
 * novo antes de recusar: o arquivo que acabou de aparecer (token revelado, imagem trocada no mundo)
 * desce na hora.
 */
export class FileAccess {
  private readonly cache = new Map<string, { at: number; ids: Set<string> }>();

  constructor(
    private readonly ctx: AppContext,
    private readonly hub: RealtimeHub,
    private readonly now: () => number = Date.now,
  ) {}

  canDownload(file: StoredFile, userId: string): boolean {
    if (file.ownerId === userId) return true;
    const tables = this.ctx.tables.listForUser(userId).filter((t) => t.id === file.tableId || (!!file.worldId && t.worldId === file.worldId));
    if (tables.some((t) => t.role === 'gm')) return true;
    return tables.some((t) => this.sees(t.id, t.worldId, userId, file.id));
  }

  /**
   * O arquivo está no que a conta recebe da mesa? Do cache, se ele ainda vale e tem o id; senão,
   * calculado de novo (quem pede um arquivo que acabou de aparecer recebe na hora).
   */
  private sees(tableId: string, worldId: string, userId: string, fileId: string): boolean {
    const key = `${tableId}:${userId}`;
    const cached = this.cache.get(key);
    const now = this.now();
    if (cached && now - cached.at < CACHE_MS && cached.ids.has(fileId)) return true;
    return this.compute(key, tableId, worldId, userId, now).has(fileId);
  }

  private compute(key: string, tableId: string, worldId: string, userId: string, now: number): Set<string> {
    const viewer = { role: 'player' as const, userId };
    const state = this.hub.stateSeenBy(tableId, worldId, viewer);
    const lore = projectLore(this.ctx.worlds.listItemsForMember(tableId, userId) as WorldItem[], state, viewer);
    const ids = collectBlobIds(lore, collectBlobIds(state));
    this.prune(now);
    this.cache.set(key, { at: now, ids });
    return ids;
  }

  private prune(now: number): void {
    if (this.cache.size < CACHE_MAX) return;
    for (const [key, entry] of this.cache) if (now - entry.at >= CACHE_MS) this.cache.delete(key);
  }
}
