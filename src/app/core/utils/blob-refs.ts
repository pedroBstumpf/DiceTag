/**
 * Referências a arquivos (imagens e sons) dentro dos dados do jogo (funções puras, sem Angular).
 *
 * Toda referência a um arquivo é um campo cujo nome termina em `blobId` (`blobId`, `mapBlobId`,
 * `maleBlobId`…), em qualquer nível: estado da mesa, itens do mundo, fichas. As imagens dentro do
 * texto rico (o `content` dos documentos e das páginas de anotações) também contam: cada uma é um
 * `<img data-blob-id="…">` (`RICH_TEXT_IMAGE_ATTR`). O servidor usa para saber que arquivos ainda são
 * usados (limpeza) e quais o jogador pode baixar (o que a projeção entrega a ele).
 */

/** O campo guarda o id de um arquivo? */
export const isBlobField = (key: string): boolean => /blobid$/i.test(key);

/** Atributo da imagem no HTML do texto rico que guarda o id do arquivo. */
export const RICH_TEXT_IMAGE_ATTR = 'data-blob-id';

/** Campo com texto rico (HTML do editor): documentos do Worldbuild e páginas de anotações. */
const RICH_TEXT_FIELD = 'content';

/** `data-blob-id="<id>"` (ids com letras, números, `-` e `_`, como os do servidor). */
const RICH_TEXT_IMAGE = /data-blob-id="([A-Za-z0-9_-]{1,64})"/g;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Ids das imagens citadas num HTML do texto rico, acrescentados a `into` (sem repetir). */
export function richTextBlobIds(html: string, into: Set<string> = new Set()): Set<string> {
  if (!html.includes(RICH_TEXT_IMAGE_ATTR)) return into;
  for (const match of html.matchAll(RICH_TEXT_IMAGE)) into.add(match[1]);
  return into;
}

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
      // Só o campo de texto rico: texto comum (chat, anotações do mapa) não cita arquivos
      else if (key === RICH_TEXT_FIELD && typeof inner === 'string') richTextBlobIds(inner, into);
      else visit(inner);
    }
  };
  visit(value);
  return into;
}

/** O HTML com cada id de imagem trocado pelo de `ids` (os que não estão nele ficam como estão). */
export function replaceRichTextBlobIds(html: string, ids: ReadonlyMap<string, string>): string {
  if (!ids.size || !html.includes(RICH_TEXT_IMAGE_ATTR)) return html;
  return html.replace(RICH_TEXT_IMAGE, (whole, id: string) => {
    const next = ids.get(id);
    return next ? `${RICH_TEXT_IMAGE_ATTR}="${next}"` : whole;
  });
}
