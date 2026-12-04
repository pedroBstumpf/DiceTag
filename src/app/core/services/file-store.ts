import { newId } from '../utils/id';

/**
 * Arquivos binários (mapas, imagens de token e de itens, áudios) guardados por id — o
 * "FilesRepository" do SPEC.md §2. Os objetos de domínio guardam só o id (`blobId`).
 *
 * Implementações: `ServerFileStore` (servidor: arquivos da mesa ou do mundo abertos) e
 * `MemoryFileStore` (só na memória, enquanto nada do servidor está aberto, e nos testes).
 */
export abstract class FileStore {
  /** Guarda o arquivo e devolve o id dele. Pode falhar (ex.: servidor recusou o tipo ou a cota acabou). */
  abstract put(file: Blob): Promise<string>;
  /** O arquivo, ou undefined se não existir (ou não estiver acessível). */
  abstract get(id: string): Promise<Blob | undefined>;
  /** Apaga o arquivo (sem erro se já não existir ou se a conta não puder apagá-lo). */
  abstract remove(id: string): Promise<void>;

  /** Duplica o arquivo (cada cópia de ficha ou de item cuida da sua). undefined = original não existe. */
  async copy(id: string): Promise<string | undefined> {
    const blob = await this.get(id);
    return blob ? this.put(blob) : undefined;
  }
}

/** Arquivos só na memória: somem ao recarregar a página (mesa sem sala, nos testes). */
export class MemoryFileStore extends FileStore {
  private readonly files = new Map<string, Blob>();

  put(file: Blob): Promise<string> {
    const id = newId();
    this.files.set(id, file);
    return Promise.resolve(id);
  }

  get(id: string): Promise<Blob | undefined> {
    return Promise.resolve(this.files.get(id));
  }

  remove(id: string): Promise<void> {
    this.files.delete(id);
    return Promise.resolve();
  }
}
