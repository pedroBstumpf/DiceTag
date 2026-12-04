import type { AppContext } from '../context';
import { collectBlobIds } from '../domain';
import type { UnusedSweep } from '../repositories/files';

/** De quanto em quanto tempo a limpeza dos arquivos sem uso roda (além da subida do servidor). */
export const FILES_SWEEP_INTERVAL_MS = 24 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/**
 * Limpeza dos arquivos sem uso: um arquivo está em uso se algum estado de mesa (gravado ou de uma
 * sala aberta, ainda não gravado) ou algum item de mundo o cita (campo `*blobId`, `collectBlobIds`).
 * O conjunto é de todas as mesas e mundos, não só do escopo do arquivo: um id citado em qualquer
 * lugar nunca é apagado. Quem fica `FILES_UNUSED_DAYS` sem ser citado sai (`sweepUnused`).
 *
 * `openStates`: estados das salas abertas (`RealtimeHub.openStates`).
 */
export async function sweepUnusedFiles(ctx: AppContext, openStates: () => readonly unknown[], now = Date.now()): Promise<UnusedSweep> {
  const used = new Set<string>();
  for (const json of ctx.tables.allStatesJson()) collectBlobIds(JSON.parse(json) as unknown, used);
  for (const json of ctx.worlds.allItemsJson()) collectBlobIds(JSON.parse(json) as unknown, used);
  for (const state of openStates()) collectBlobIds(state, used);
  return ctx.files.sweepUnused((id) => used.has(id), now, ctx.config.FILES_UNUSED_DAYS * DAY_MS);
}
