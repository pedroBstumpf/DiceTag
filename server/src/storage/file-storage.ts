import type { Readable } from 'node:stream';

/**
 * Onde fica o CONTEÚDO dos arquivos enviados (mapas, imagens, sons). Os metadados (dono, mesa,
 * mundo, tipo, tamanho) ficam no banco (`FilesRepository`); aqui só bytes, guardados por uma chave
 * opaca escolhida pelo servidor (o id do primeiro envio daquele conteúdo).
 *
 * Interface para trocar o lugar sem mexer nas rotas: hoje o disco (`DiskFileStorage`); na
 * publicação, um armazenamento de objetos como o Cloudflare R2 (PUBLISH.md §5). Por isso nada aqui
 * expõe caminhos, só chaves; o único caminho é o do temporário de um envio em andamento, que fica
 * sempre no disco local (o envio chega em streaming e é conferido antes de ser guardado).
 */
export interface FileStorage {
  /** Arquivo local onde um envio em andamento é recebido (lança se a chave não for segura). */
  tempPath(key: string): string;
  /** Guarda o conteúdo recebido em `tempPath` com a chave; o temporário deixa de existir. */
  save(key: string, tempPath: string): Promise<void>;
  /** Conteúdo guardado com a chave, em streaming. */
  read(key: string): Promise<Readable>;
  /** Apaga o conteúdo da chave (chave que não existe não é erro). */
  remove(key: string): Promise<void>;
  /** Chaves guardadas (conferência e limpeza do que ficou sem registro). */
  keys(): Promise<string[]>;
}
