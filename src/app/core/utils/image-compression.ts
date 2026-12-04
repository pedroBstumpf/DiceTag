/**
 * Compressão de imagens antes de enviá-las ao servidor: PNG e JPEG viram WebP pelo próprio
 * navegador (`<canvas>`), sem biblioteca. Economiza o espaço da mesa e o tempo de download dos
 * jogadores (mapas costumam ter vários MB).
 *
 * Fica como veio (e o servidor confere o tipo do mesmo jeito):
 * - GIF (perderia a animação) e WebP (já comprimido);
 * - imagem pequena (não compensa) ou grande demais para o `<canvas>` do aparelho;
 * - navegador que não gera WebP (devolve PNG no lugar) ou resultado que não economiza o bastante.
 *
 * As regras são funções puras (com spec); `compressImage` usa as APIs de imagem do navegador.
 * Sem Angular.
 */

/** Tipos que valem a pena converter. */
const COMPRESSIBLE = new Set(['image/png', 'image/jpeg']);
/** Abaixo disso não compensa (tokens e ícones pequenos). */
export const MIN_COMPRESS_BYTES = 200 * 1024;
/** Acima disso o `<canvas>` de muitos aparelhos falha ou esgota a memória. */
export const MAX_COMPRESS_PIXELS = 40_000_000;
/** Qualidade do WebP (0 a 1): alta, para mapas e retratos não perderem detalhe visível. */
export const WEBP_QUALITY = 0.9;
/** Só troca se o WebP ficar com no máximo esta fração do original. */
export const MAX_RESULT_RATIO = 0.9;

/** Vale tentar converter este arquivo? */
export function shouldTryCompress(type: string, size: number): boolean {
  return COMPRESSIBLE.has(type.toLowerCase()) && size >= MIN_COMPRESS_BYTES;
}

/** A imagem cabe no `<canvas>` com folga? */
export function fitsCanvas(width: number, height: number): boolean {
  return width > 0 && height > 0 && width * height <= MAX_COMPRESS_PIXELS;
}

/** O resultado é mesmo WebP e economiza o bastante? */
export function keepCompressed(originalSize: number, result: { type: string; size: number }): boolean {
  return result.type === 'image/webp' && result.size > 0 && result.size <= originalSize * MAX_RESULT_RATIO;
}

/** Nome do arquivo convertido: a mesma base com `.webp` (o servidor confere extensão e conteúdo). */
export function webpName(name: string): string {
  const base = name.trim().replace(/\.[a-z0-9]{1,8}$/i, '');
  return `${base || 'arquivo'}.webp`;
}

/**
 * A imagem em WebP, se compensar; senão o próprio arquivo. Nunca falha: qualquer problema do
 * navegador (sem `createImageBitmap`, `<canvas>` recusado) devolve o original.
 */
export async function compressImage<T extends Blob>(file: T): Promise<T | File> {
  if (!shouldTryCompress(file.type, file.size) || typeof createImageBitmap !== 'function') return file;
  let bitmap: ImageBitmap | undefined;
  try {
    // Orientação da foto (EXIF) aplicada ao desenhar: o WebP sai já na posição certa
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    if (!fitsCanvas(bitmap.width, bitmap.height)) return file;
    const result = await encodeWebp(bitmap);
    if (!result || !keepCompressed(file.size, result)) return file;
    const name = 'name' in file && typeof file.name === 'string' ? file.name : '';
    return new File([result], webpName(name), { type: 'image/webp' });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}

/** Desenha num canvas (fora da tela, se houver) e gera o WebP. */
async function encodeWebp(bitmap: ImageBitmap): Promise<Blob | null> {
  if (typeof OffscreenCanvas === 'function') {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0);
    return canvas.convertToBlob({ type: 'image/webp', quality: WEBP_QUALITY });
  }
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(bitmap, 0, 0);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', WEBP_QUALITY));
}
