import type { TableRole } from '../domain';

/** Uma pessoa conectada à sala, como vai na mensagem `presence`. */
export interface PresencePerson {
  userId: string;
  name: string;
  role: TableRole;
}

/** O que a lista precisa de cada conexão (o `Client` da sala tem isso e mais). */
interface Connection {
  userId: string;
  userName: string;
  role: TableRole;
  /** Visão do Modo Streamer: não é uma pessoa na mesa. */
  streamer?: boolean;
}

/**
 * Quem está na sala agora: uma linha por conta (a mesma conta em duas abas aparece uma vez),
 * o mestre primeiro e depois os jogadores por nome. Só nome, conta e papel: nada da ficha.
 * A visão do streamer não conta.
 */
export function presenceOf(connections: Iterable<Connection>): PresencePerson[] {
  const people = new Map<string, PresencePerson>();
  for (const c of connections) {
    if (c.streamer) continue;
    if (!people.has(c.userId)) people.set(c.userId, { userId: c.userId, name: c.userName, role: c.role });
  }
  return [...people.values()].sort((a, b) => {
    if (a.role !== b.role) return a.role === 'gm' ? -1 : 1;
    return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
  });
}
