/**
 * Referências a arquivos (imagens e sons) dentro dos dados do jogo (funções puras, sem Angular).
 *
 * Toda referência a um arquivo é um campo cujo nome termina em `blobId` (`blobId`, `mapBlobId`,
 * `maleBlobId`…), em qualquer nível: estado da mesa, itens do mundo, fichas. O navegador usa para
 * levar uma mesa ao servidor (`browser-copy.ts`); o servidor, para saber que arquivos ainda são
 * usados (limpeza) e quais o jogador pode baixar (o que a projeção entrega a ele).
 */

/** O campo guarda o id de um arquivo? */
export const isBlobField = (key: string): boolean => /blobid$/i.test(key);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Ids de todos os arquivos citados em `value`, acrescentados a `into` (sem repetir). */
export function collectBlobIds(value: unknown, into: Set<string> = new Set()): Set<string> {
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (!isRecord(node)) return;
    for (const [key, inner] of Object.entries(node)) {
      if (isBlobField(key) && typeof inner === 'string' && inner) into.add(inner);
      else visit(inner);
    }
  };
  visit(value);
  return into;
}
