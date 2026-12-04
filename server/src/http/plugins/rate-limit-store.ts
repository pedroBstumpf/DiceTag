import type { FastifyRateLimitStore, FastifyRateLimitStoreCtor } from '@fastify/rate-limit';
import { MemoryCounters, type CounterStore } from '../../security/counters';

type IncrCallback = Parameters<FastifyRateLimitStore['incr']>[1];
type ChildOptions = Parameters<FastifyRateLimitStore['child']>[0];

/**
 * Armazenamento das contagens do `@fastify/rate-limit` (janela fixa: a contagem começa na primeira
 * requisição e zera quando a janela vence).
 *
 * - Limite geral (todas as rotas) e rotas com limite próprio comum: em memória (`MemoryCounters`).
 *   São muitas requisições e a janela é de um minuto: não vale uma escrita no banco por requisição.
 * - Rotas com `persist: true` no limite (`AUTH_RATE_LIMIT`: login, convite, recuperação de senha):
 *   no banco (`persistent`), para um reinício do servidor não zerar a contagem de quem ataca. A
 *   chave leva o método e o caminho da rota, como as contagens em memória, que são uma por rota.
 */
export function rateLimitStore(persistent: CounterStore, now: () => number = Date.now): FastifyRateLimitStoreCtor {
  class Store implements FastifyRateLimitStore {
    constructor(
      _options?: unknown,
      private readonly counters: CounterStore = new MemoryCounters(),
      private readonly prefix = '',
    ) {}

    incr(key: string, callback: IncrCallback, timeWindow: number): void {
      try {
        const t = now();
        const id = this.prefix + key;
        const current = this.counters.get(id, t);
        const next = current ? { ...current, count: current.count + 1, updatedAt: t } : { count: 1, updatedAt: t, expiresAt: t + timeWindow };
        this.counters.put(id, next);
        callback(null, { current: next.count, ttl: next.expiresAt - t });
      } catch (err) {
        callback(err as Error);
      }
    }

    /** Uma contagem por rota com limite próprio; `persist` (opção nossa, repassada pelo plugin) vai para o banco. */
    child(routeOptions: ChildOptions): FastifyRateLimitStore {
      const options = routeOptions as unknown as { persist?: boolean; routeInfo?: { method?: unknown; url?: unknown } };
      if (!options.persist) return new Store();
      const route = `${String(options.routeInfo?.method)} ${String(options.routeInfo?.url)}`;
      return new Store(undefined, persistent, `limite:${route}|`);
    }
  }
  return Store;
}
