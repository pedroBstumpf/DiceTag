import { uploadName } from '../utils/file-name';
import { compressImage } from '../utils/image-compression';
import { withoutImageMetadata } from '../utils/image-metadata';
import { FileStore } from './file-store';
import { ServerApiService } from './server-api.service';

/** De quem são os arquivos: de uma mesa (qualquer membro envia) ou de um mundo (só o dono envia). */
export type FileScope = { tableId: string } | { worldId: string };

/**
 * Arquivos guardados no servidor (`/api/files`), de uma mesa online ou de um mundo do servidor.
 *
 * O servidor confere o tipo pelos bytes (só imagens raster e áudio), aplica as cotas da conta e
 * da mesa e só entrega o arquivo a quem participa. O id é gerado pelo servidor. Não é um serviço
 * do Angular: cada mesa ou mundo aberto cria o seu.
 *
 * Único caminho de envio ao servidor: imagens saem daqui sem metadados (EXIF, localização), porque
 * os outros participantes baixam o arquivo, e PNG/JPEG grandes saem em WebP (`compressImage`).
 */
export class ServerFileStore extends FileStore {
  constructor(
    private readonly api: ServerApiService,
    private readonly scope: FileScope,
  ) {
    super();
  }

  async put(original: Blob): Promise<string> {
    // PNG/JPEG grandes viram WebP (quando compensa); o que continuar no formato original perde os metadados
    const file = await withoutImageMetadata(await compressImage(original));
    const query = 'tableId' in this.scope ? `tableId=${encodeURIComponent(this.scope.tableId)}` : `worldId=${encodeURIComponent(this.scope.worldId)}`;
    const { file: saved } = await this.api.upload<{ file: { id: string } }>(`/files?${query}`, file, uploadName(file));
    return saved.id;
  }

  get(id: string): Promise<Blob | undefined> {
    return this.api.getBlob(`/files/${encodeURIComponent(id)}`);
  }

  async remove(id: string): Promise<void> {
    // Jogador não apaga arquivo do mestre (403) e o arquivo pode já ter sumido (404): nada a fazer
    await this.api.delete(`/files/${encodeURIComponent(id)}`).catch(() => undefined);
  }
}
