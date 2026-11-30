/** Abaixo disto a diferença não se ouve: quem acabou de receber o comando começa do início. */
const SEEK_MIN_SECONDS = 0.5;

/**
 * Ponto da faixa (em segundos) para quem entra agora ouvir o mesmo que os outros.
 * `elapsedMs`: tempo desde o início da faixa (negativo se o relógio desta máquina estiver atrasado).
 * Com repetição, dá a volta; sem repetição, null = a faixa já acabou. Duração desconhecida (ainda não
 * lida ou transmissão) começa do início.
 */
export function trackOffset(elapsedMs: number, duration: number, loop: boolean): number | null {
  const seconds = elapsedMs / 1000;
  if (seconds < SEEK_MIN_SECONDS || !Number.isFinite(duration) || duration <= 0) return 0;
  if (loop) return seconds % duration;
  return seconds >= duration ? null : seconds;
}

// --- Avançar e voltar ----------------------------------------------------------

/** Folga antes do fim ao pular: pular para o fim exato encerraria a faixa sem tocar nada. */
const SEEK_END_MARGIN = 0.25;

/**
 * Ponto pedido (segundos) dentro da faixa: entre 0 e um pouco antes do fim.
 * Duração desconhecida = só não deixa negativo.
 */
export function clampSeek(seconds: number, duration: number): number {
  const wanted = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  if (!Number.isFinite(duration) || duration <= 0) return wanted;
  return Math.min(wanted, Math.max(0, duration - SEEK_END_MARGIN));
}

/** Tempo da faixa como texto: "0:05", "3:15", "1:02:03". Desconhecido = "–:––". */
export function formatTrackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '–:––';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
