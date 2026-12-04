/**
 * Contadores de tentativas com prazo (falhas de login, limite de requisições por IP).
 *
 * Duas implementações com a mesma interface:
 * - `ThrottleCountersRepository` (SQLite): para o que precisa sobreviver a um reinício do servidor
 *   (falhas de login e as rotas de autenticação: quem ataca não ganha tentativas novas a cada
 *   atualização do servidor);
 * - `MemoryCounters` (abaixo): para o limite geral de requisições, alto e de janela curta, que não
 *   vale uma escrita no banco a cada requisição.
 */

export interface Counter {
  count: number;
  /** Última vez que o contador mudou (ms). */
  updatedAt: number;
  /** Depois disto o contador é esquecido (ms). */
  expiresAt: number;
}

export interface CounterStore {
  /** Contador ainda válido em `now` (vencido = null). */
  get(key: string, now: number): Counter | null;
  put(key: string, counter: Counter): void;
  delete(key: string): void;
}

/** Contadores em memória, com no máximo `maxEntries` chaves (as vencidas e depois as mais antigas saem). */
export class MemoryCounters implements CounterStore {
  private readonly counters = new Map<string, Counter>();

  constructor(private readonly maxEntries = 5000) {}

  get(key: string, now: number): Counter | null {
    const counter = this.counters.get(key);
    if (!counter) return null;
    if (counter.expiresAt <= now) {
      this.counters.delete(key);
      return null;
    }
    return counter;
  }

  put(key: string, counter: Counter): void {
    // Regravar move a chave para o fim do Map (ordem de inserção = da mais antiga à mais nova)
    this.counters.delete(key);
    this.counters.set(key, counter);
    if (this.counters.size > this.maxEntries) this.prune(counter.updatedAt);
  }

  delete(key: string): void {
    this.counters.delete(key);
  }

  private prune(now: number): void {
    for (const [key, counter] of this.counters) if (counter.expiresAt <= now) this.counters.delete(key);
    for (const key of this.counters.keys()) {
      if (this.counters.size <= this.maxEntries) break;
      this.counters.delete(key);
    }
  }
}
