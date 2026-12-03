/**
 * Qualidade da conexão pelo ping (tempo de ida e volta até o servidor, medido por ele),
 * como nos indicadores de jogos: verde, amarelo ou vermelho. Puro, sem Angular.
 */

export type PingLevel = 'good' | 'fair' | 'poor' | 'unknown';

/** Até aqui (ms, exclusivo) o ping é bom; depois, razoável até `PING_FAIR_MS`; acima, ruim. */
export const PING_GOOD_MS = 100;
export const PING_FAIR_MS = 250;

/** Nível do ping; sem medida ainda = `unknown`. */
export function pingLevel(ms: number | undefined): PingLevel {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return 'unknown';
  if (ms < PING_GOOD_MS) return 'good';
  return ms < PING_FAIR_MS ? 'fair' : 'poor';
}

const LABELS: Record<PingLevel, string> = {
  good: 'Conexão boa',
  fair: 'Conexão instável',
  poor: 'Conexão ruim',
  unknown: 'Medindo a conexão…',
};

/** Texto da dica: "Conexão boa · 40 ms" (sem medida, só o aviso). */
export function pingText(ms: number | undefined): string {
  const level = pingLevel(ms);
  return level === 'unknown' ? LABELS.unknown : `${LABELS[level]} · ${ms} ms`;
}
