import { createReadStream, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { readdir, rename, rm } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { isSafeId } from '../lib/ids';
import type { FileStorage } from './file-storage';

/** Sufixo dos arquivos ainda sendo recebidos (nunca casa com uma chave: chaves não têm ponto). */
export const TEMP_SUFFIX = '.part';

/**
 * Conteúdo dos arquivos numa pasta do disco (`FILES_DIR`), um arquivo por chave.
 *
 * O nome em disco é a chave gerada pelo servidor (UUID), sem extensão e sem nada escolhido por quem
 * enviou: não há como montar um caminho para fora da pasta (path traversal) nem sobrescrever outro
 * arquivo. `pathOf` confere isso de novo antes de qualquer acesso.
 */
export class DiskFileStorage implements FileStorage {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = resolve(dir);
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    // Envios interrompidos por uma queda do servidor deixam temporários: não servem para nada
    for (const name of readdirSync(this.dir)) if (name.endsWith(TEMP_SUFFIX)) rmSync(resolve(this.dir, name), { force: true });
  }

  /** Caminho em disco da chave (lança se a chave não for segura). */
  private pathOf(key: string): string {
    if (!isSafeId(key)) throw new Error('chave de arquivo inválida');
    const path = resolve(this.dir, key);
    if (!path.startsWith(this.dir + sep)) throw new Error('caminho fora da pasta de arquivos');
    return path;
  }

  tempPath(key: string): string {
    return `${this.pathOf(key)}${TEMP_SUFFIX}`;
  }

  async save(key: string, tempPath: string): Promise<void> {
    await rename(tempPath, this.pathOf(key));
  }

  async read(key: string): Promise<Readable> {
    return createReadStream(this.pathOf(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }

  async keys(): Promise<string[]> {
    const entries = await readdir(this.dir, { withFileTypes: true });
    return entries.filter((e) => e.isFile() && !e.name.endsWith(TEMP_SUFFIX) && isSafeId(e.name)).map((e) => e.name);
  }
}
