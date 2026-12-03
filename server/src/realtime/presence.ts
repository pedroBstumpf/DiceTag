import type { TableRole } from '../domain';

/** Uma pessoa conectada à sala, como vai na mensagem `presence`. */
export interface PresencePerson {
  userId: string;
  name: string;
  role: TableRole;
  /** Tempo de ida e volta até o servidor, em ms (arredondado; sem medida ainda = ausente). */
  ping?: number;
}

/** O que a lista precisa de cada conexão (o `Client` da sala tem isso e mais). */
interface Connection {
  userId: string;
  userName: string;
  role: TableRole;
  /** Visão do Modo Streamer: não é uma pessoa na mesa. */
  streamer?: boolean;
  /** Último tempo de ida e volta medido nesta conexão (ms). */
  ping?: number;
}

/** O ping vai arredondado: variações pequenas não mudam a lista (nem fazem reenviá-la). */
const PING_STEP_MS = 10;

/**
 * Quem está na sala agora: uma linha por conta (a mesma conta em duas abas aparece uma vez,
 * com o melhor ping entre elas), o mestre primeiro e depois os jogadores por nome. Só nome,
 * conta, papel e ping: nada da ficha. A visão do streamer não conta.
 */
export function presenceOf(connections: Iterable<Connection>): PresencePerson[] {
  const people = new Map<string, PresencePerson>();
  for (const c of connections) {
    if (c.streamer) continue;
    const person = people.get(c.userId) ?? { userId: c.userId, name: c.userName, role: c.role };
    if (c.ping !== undefined) {
      const ping = Math.round(c.ping / PING_STEP_MS) * PING_STEP_MS;
      if (person.ping === undefined || ping < person.ping) person.ping = ping;
    }
    people.set(c.userId, person);
  }
  return [...people.values()].sort((a, b) => {
    if (a.role !== b.role) return a.role === 'gm' ? -1 : 1;
    return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
  });
}
