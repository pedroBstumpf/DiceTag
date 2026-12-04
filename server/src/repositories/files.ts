import type { Readable } from 'node:stream';
import { transaction, type Db } from '../db/database';
import type { FileStorage } from '../storage/file-storage';

/** Cotas de espaço (bytes) conferidas ao gravar um arquivo novo. */
export interface FileQuota {
  /** Total dos arquivos enviados pela conta. */
  user: number;
  /** Total dos arquivos de uma mesa (de todos os membros). */
  table: number;
}

export interface FileRecord {
  id: string;
  ownerId: string;
  tableId: string | null;
  worldId: string | null;
  mime: string;
  size: number;
  sha256: string;
  createdAt: number;
}

/** Registro com a chave do conteúdo no armazenamento (uso interno do servidor). */
export interface StoredFile extends FileRecord {
  contentKey: string;
}

/** Resultado da limpeza dos arquivos sem uso. */
export interface UnusedSweep {
  /** Passaram a contar como sem uso agora. */
  marked: number;
  /** Voltaram a ser usados (o prazo recomeça se saírem de novo). */
  restored: number;
  /** Sem uso por mais que o prazo: apagados. */
  deleted: number;
}

/**
 * Quem pode baixar o arquivo `f` pelo banco: quem enviou, membro da mesa dele ou de uma mesa que se
 * passa no mundo dele. Parâmetros: a conta, três vezes. O jogador ainda passa pela conferência da
 * projeção (`FileAccess`): só baixa o que o servidor já entrega a ele.
 */
const CAN_SEE = `(
  f.owner_id = ?
  OR EXISTS (SELECT 1 FROM table_members m WHERE m.table_id = f.table_id AND m.user_id = ?)
  OR EXISTS (SELECT 1 FROM game_tables t JOIN table_members m ON m.table_id = t.id WHERE t.world_id = f.world_id AND m.user_id = ?)
)`;

/**
 * Arquivos enviados (mapas, imagens, áudios): metadados no banco, conteúdo no armazenamento
 * (`FileStorage`: disco hoje, R2 na publicação).
 *
 * **Conteúdo compartilhado:** cada envio ganha o próprio registro (id, dono, mesa ou mundo, cota),
 * mas conteúdo igual (mesmo SHA-256 e tamanho) fica guardado uma vez só, na chave do primeiro envio
 * (`content_key`). Apagar um registro só apaga o conteúdo quando nenhum outro aponta para ele: o
 * mesmo arquivo usado em dois lugares continua num deles quando sai do outro.
 *
 * Quem pode ver ou apagar é conferido **na própria consulta** (BACKEND_SECURITY.md §3 e §8).
 */
export class FilesRepository {
  constructor(
    private readonly db: Db,
    private readonly storage: FileStorage,
  ) {}

  /** Arquivo local onde chega o envio `id` (o conteúdo vem em streaming e é conferido antes de guardar). */
  tempPathOf(id: string): string {
    return this.storage.tempPath(id);
  }

  /**
   * Torna definitivo um envio recebido em `tempPath`, **só se couber nas cotas** — a conferência e o
   * registro são uma instrução só, então dois envios ao mesmo tempo nunca passam juntos da cota.
   * Conteúdo que já existe não é guardado de novo: o registro aponta para ele. Devolve false (sem
   * guardar nada) se não couber; o temporário fica para quem chamou apagar.
   */
  async commit(record: FileRecord, tempPath: string, quota: FileQuota): Promise<boolean> {
    // Conteúdo igual já guardado: consulta e registro no mesmo passo (sem `await` no meio), para uma
    // exclusão simultânea não apagar o conteúdo entre os dois
    const shared = this.db
      .prepare('SELECT content_key FROM files WHERE sha256 = ? AND size = ? ORDER BY created_at LIMIT 1')
      .get(record.sha256, record.size) as { content_key: string } | undefined;
    if (shared) return this.insert(record, shared.content_key, quota);

    await this.storage.save(record.id, tempPath);
    try {
      if (this.insert(record, record.id, quota)) return true;
    } catch (err) {
      await this.storage.remove(record.id);
      throw err;
    }
    await this.storage.remove(record.id);
    return false;
  }

  /** Grava o registro se couber nas cotas (devolve se gravou). */
  private insert(record: FileRecord, contentKey: string, quota: FileQuota): boolean {
    const inserted = this.db
      .prepare(
        `INSERT INTO files (id, owner_id, table_id, world_id, mime, size, sha256, created_at, content_key)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COALESCE(SUM(size), 0) FROM files WHERE owner_id = ?) + ? <= ?
           AND (? IS NULL OR (SELECT COALESCE(SUM(size), 0) FROM files WHERE table_id = ?) + ? <= ?)`,
      )
      .run(
        record.id, record.ownerId, record.tableId, record.worldId, record.mime, record.size, record.sha256, record.createdAt, contentKey,
        record.ownerId, record.size, quota.user,
        record.tableId, record.tableId, record.size, quota.table,
      );
    return Number(inserted.changes) > 0;
  }

  /** Arquivo que a conta pode baixar pelo banco (null se não existe ou não pode: a rota responde 404 nos dois casos). */
  findAccessible(id: string, userId: string): StoredFile | null {
    const row = this.db.prepare(`SELECT f.* FROM files f WHERE f.id = ? AND ${CAN_SEE}`).get(id, userId, userId, userId) as FileRow | undefined;
    return row ? toStored(row) : null;
  }

  /** Conteúdo do arquivo, em streaming. */
  open(file: StoredFile): Promise<Readable> {
    return this.storage.read(file.contentKey);
  }

  /**
   * Apaga o arquivo se a conta pode: quem enviou ou o mestre da mesa do arquivo.
   * Devolve false sem apagar nada caso contrário.
   */
  async deleteIfAllowed(id: string, userId: string): Promise<boolean> {
    const row = this.db.prepare('SELECT content_key FROM files WHERE id = ?').get(id) as { content_key: string } | undefined;
    if (!row) return false;
    const removed = this.db
      .prepare(
        `DELETE FROM files WHERE id = ? AND (
           owner_id = ? OR table_id IN (SELECT table_id FROM table_members WHERE user_id = ? AND role = 'gm')
         )`,
      )
      .run(id, userId, userId);
    if (!Number(removed.changes)) return false;
    await this.releaseContents([row.content_key]);
    return true;
  }

  /** Espaço usado pela conta, em bytes (para a cota). */
  usedBytes(ownerId: string): number {
    return Number((this.db.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM files WHERE owner_id = ?').get(ownerId) as { n: number }).n);
  }

  /** Espaço usado pelos arquivos da mesa, em bytes (para a cota da mesa). */
  tableBytes(tableId: string): number {
    return Number((this.db.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM files WHERE table_id = ?').get(tableId) as { n: number }).n);
  }

  /** Arquivos enviados pela conta (exportação de dados), mais recentes primeiro. */
  listByOwner(ownerId: string): FileRecord[] {
    return (this.db.prepare('SELECT * FROM files WHERE owner_id = ? ORDER BY created_at DESC').all(ownerId) as unknown as FileRow[]).map(toFile);
  }

  idsByOwner(ownerId: string): string[] {
    return (this.db.prepare('SELECT id FROM files WHERE owner_id = ?').all(ownerId) as { id: string }[]).map((r) => r.id);
  }

  idsByTable(tableId: string): string[] {
    return (this.db.prepare('SELECT id FROM files WHERE table_id = ?').all(tableId) as { id: string }[]).map((r) => r.id);
  }

  idsByWorld(worldId: string): string[] {
    return (this.db.prepare('SELECT id FROM files WHERE world_id = ?').all(worldId) as { id: string }[]).map((r) => r.id);
  }

  /**
   * Uso interno (mesa, mundo ou conta excluídos, limpeza): apaga os registros numa transação e
   * depois o conteúdo que ficou sem nenhum registro. Conteúdo já ausente não é erro.
   */
  async delete(ids: readonly string[]): Promise<void> {
    if (!ids.length) return;
    const find = this.db.prepare('SELECT content_key FROM files WHERE id = ?');
    const remove = this.db.prepare('DELETE FROM files WHERE id = ?');
    const keys = new Set<string>();
    transaction(this.db, () => {
      for (const id of ids) {
        const row = find.get(id) as { content_key: string } | undefined;
        if (row) keys.add(row.content_key);
        remove.run(id);
      }
    });
    await this.releaseContents([...keys]);
  }

  /**
   * Chaves de conteúdo dos arquivos: quem vai apagar registros em cascata (conta excluída) guarda
   * antes e depois passa a `releaseContents`, senão o conteúdo ficaria sem registro no armazenamento.
   */
  contentKeysOf(ids: readonly string[]): string[] {
    const find = this.db.prepare('SELECT content_key FROM files WHERE id = ?');
    return [...new Set(ids.flatMap((id) => (find.get(id) as { content_key: string } | undefined)?.content_key ?? []))];
  }

  /** Apaga do armazenamento o conteúdo das chaves que nenhum registro usa mais. */
  async releaseContents(keys: readonly string[]): Promise<void> {
    const used = this.db.prepare('SELECT 1 FROM files WHERE content_key = ? LIMIT 1');
    // Conferido de uma vez, antes de qualquer `await`: um envio novo só reaproveita chave com registro
    const orphans = keys.filter((key) => !used.get(key));
    for (const key of orphans) await this.storage.remove(key);
  }

  // --- Manutenção ----------------------------------------------------------------------------

  /**
   * Na subida do servidor, antes de aceitar envios:
   * - conteúdos repetidos (de antes do conteúdo compartilhado, ou de dois envios iguais ao mesmo
   *   tempo) passam a uma chave só, a mais antiga que existe no armazenamento;
   * - conteúdo no armazenamento sem nenhum registro (exclusão interrompida) é apagado.
   * Devolve quantos conteúdos saíram.
   */
  async maintain(): Promise<number> {
    const stored = new Set(await this.storage.keys());
    const groups = this.db
      .prepare('SELECT sha256, size FROM files GROUP BY sha256, size HAVING COUNT(DISTINCT content_key) > 1')
      .all() as { sha256: string; size: number }[];
    const keysOf = this.db.prepare('SELECT content_key FROM files WHERE sha256 = ? AND size = ? GROUP BY content_key ORDER BY MIN(created_at)');
    const point = this.db.prepare('UPDATE files SET content_key = ? WHERE sha256 = ? AND size = ?');
    for (const { sha256, size } of groups) {
      const keep = (keysOf.all(sha256, size) as { content_key: string }[]).map((r) => r.content_key).find((key) => stored.has(key));
      if (keep) point.run(keep, sha256, size);
    }
    const used = new Set((this.db.prepare('SELECT DISTINCT content_key FROM files').all() as { content_key: string }[]).map((r) => r.content_key));
    const orphans = [...stored].filter((key) => !used.has(key));
    for (const key of orphans) await this.storage.remove(key);
    return orphans.length;
  }

  /**
   * Limpeza dos arquivos sem uso: `isUsed(id)` diz se algo (estado de uma mesa, item de um mundo)
   * cita o arquivo. Sem uso pela primeira vez, ele é marcado com a data; citado de novo, a marca
   * sai; marcado há mais de `graceMs`, ele é apagado. O prazo cobre o Ctrl+Z e o envio que acabou
   * de chegar e ainda não foi citado.
   */
  async sweepUnused(isUsed: (id: string) => boolean, now: number, graceMs: number): Promise<UnusedSweep> {
    const rows = this.db.prepare('SELECT id, unused_since FROM files').all() as { id: string; unused_since: number | null }[];
    const mark = this.db.prepare('UPDATE files SET unused_since = ? WHERE id = ?');
    const result: UnusedSweep = { marked: 0, restored: 0, deleted: 0 };
    const expired: string[] = [];
    transaction(this.db, () => {
      for (const row of rows) {
        const used = isUsed(row.id);
        if (used && row.unused_since !== null) {
          mark.run(null, row.id);
          result.restored++;
        } else if (!used && row.unused_since === null) {
          mark.run(now, row.id);
          result.marked++;
        } else if (!used && row.unused_since !== null && now - row.unused_since > graceMs) {
          expired.push(row.id);
        }
      }
    });
    await this.delete(expired);
    result.deleted = expired.length;
    return result;
  }
}

interface FileRow {
  id: string;
  owner_id: string;
  table_id: string | null;
  world_id: string | null;
  mime: string;
  size: number;
  sha256: string;
  created_at: number;
  content_key: string;
}

function toFile(row: FileRow): FileRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    tableId: row.table_id,
    worldId: row.world_id,
    mime: row.mime,
    size: row.size,
    sha256: row.sha256,
    createdAt: row.created_at,
  };
}

function toStored(row: FileRow): StoredFile {
  return { ...toFile(row), contentKey: row.content_key };
}
