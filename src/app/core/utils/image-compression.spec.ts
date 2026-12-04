import { MAX_COMPRESS_PIXELS, MIN_COMPRESS_BYTES, compressImage, fitsCanvas, keepCompressed, shouldTryCompress, webpName } from './image-compression';

describe('image-compression', () => {
  it('tenta só PNG e JPEG que não sejam pequenos', () => {
    expect(shouldTryCompress('image/png', MIN_COMPRESS_BYTES)).toBe(true);
    expect(shouldTryCompress('IMAGE/JPEG', 5_000_000)).toBe(true);
    expect(shouldTryCompress('image/png', MIN_COMPRESS_BYTES - 1)).toBe(false);
    expect(shouldTryCompress('image/gif', 5_000_000)).toBe(false);
    expect(shouldTryCompress('image/webp', 5_000_000)).toBe(false);
    expect(shouldTryCompress('audio/mpeg', 5_000_000)).toBe(false);
  });

  it('recusa imagem grande demais para o canvas', () => {
    expect(fitsCanvas(4000, 4000)).toBe(true);
    expect(fitsCanvas(MAX_COMPRESS_PIXELS, 1)).toBe(true);
    expect(fitsCanvas(MAX_COMPRESS_PIXELS + 1, 1)).toBe(false);
    expect(fitsCanvas(0, 100)).toBe(false);
  });

  it('fica com o WebP só se ele for WebP de verdade e economizar o bastante', () => {
    expect(keepCompressed(1000, { type: 'image/webp', size: 900 })).toBe(true);
    expect(keepCompressed(1000, { type: 'image/webp', size: 901 })).toBe(false);
    // Navegador sem WebP devolve PNG no lugar
    expect(keepCompressed(1000, { type: 'image/png', size: 100 })).toBe(false);
    expect(keepCompressed(1000, { type: 'image/webp', size: 0 })).toBe(false);
  });

  it('troca a extensão pelo .webp', () => {
    expect(webpName('Mapa da Ponte.PNG')).toBe('Mapa da Ponte.webp');
    expect(webpName('retrato.jpeg')).toBe('retrato.webp');
    expect(webpName('sem extensão')).toBe('sem extensão.webp');
    expect(webpName('')).toBe('arquivo.webp');
  });

  it('o que não vale tentar volta como veio, sem tocar no canvas', async () => {
    const small = new Blob([new Uint8Array(10)], { type: 'image/png' });
    expect(await compressImage(small)).toBe(small);
    const gif = new Blob([new Uint8Array(MIN_COMPRESS_BYTES)], { type: 'image/gif' });
    expect(await compressImage(gif)).toBe(gif);
  });
});
