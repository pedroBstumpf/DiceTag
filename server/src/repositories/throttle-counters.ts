import type { Db } from '../db/database';
import type { Counter, CounterStore } from '../security/counters';

/**
 * Contadores de tentativas no banco (tabela `throttle_counters`): falhas de login e o limite das
 * rotas de autenticação continuam valendo depois de reiniciar o servidor.
 *
 * A chave guardada é o HMAC da chave lógica (`hashKey`): o banco não guarda e-mails nem IPs de
 * quem tentou entrar. Os vencidos são apagados por `deleteExpired` (limpeza periódica do servidor).
 */
export class ThrottleCountersRepository implements CounterStore {
  constructor(
    private readonly db: Db,
    private readonly hashKey: (key: string) => string,
  ) {}

  get(key: string, now: number): Counter | null {
    const row = this.db.prepare('SELECT count, updated_at, expires_at FROM throttle_counters WHERE key = ? AND expires_at > ?').get(this.hashKey(key), now) as
      | { count: number; updated_at: number; expires_at: number }
      | undefined;
    return row ? { count: row.count, updatedAt: row.updated_at, expiresAt: row.expires_at } : null;
  }

  put(key: string, counter: Counter): void {
    this.db
      .prepare(
        `INSERT INTO throttle_counters (key, count, updated_at, expires_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET count = excluded.count, updated_at = excluded.updated_at, expires_at = excluded.expires_at`,
      )
      .run(this.hashKey(key), counter.count, counter.updatedAt, counter.expiresAt);
  }

  delete(key: string): void {
    this.db.prepare('DELETE FROM throttle_counters WHERE key = ?').run(this.hashKey(key));
  }

  deleteExpired(now: number): number {
    return Number(this.db.prepare('DELETE FROM throttle_counters WHERE expires_at <= ?').run(now).changes);
  }
}
