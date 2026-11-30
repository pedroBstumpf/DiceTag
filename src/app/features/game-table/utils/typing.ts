/**
 * Aviso "fulano está digitando / editando esta ficha" (mesa online): regras de ritmo e o texto.
 * O aviso é passageiro: vai pela sala como o ping, não é gravado e some sozinho.
 */

/** Intervalo mínimo entre dois avisos da mesma pessoa no mesmo lugar (o chat ou uma ficha). */
export const TYPING_NOTICE_MS = 2000;
/** Quanto tempo o aviso fica na tela sem um novo: some sozinho pouco depois de a pessoa parar. */
export const TYPING_SHOW_MS = 4000;

/** Já pode avisar de novo? `last` = horário do último aviso para o mesmo lugar (ausente = nunca). */
export function canNotifyTyping(last: number | undefined, now: number): boolean {
  return last === undefined || now - last >= TYPING_NOTICE_MS;
}

/**
 * Texto do aviso: "Ana está digitando…", "Ana e Bruno estão digitando…",
 * "Ana, Bruno e mais 2 estão digitando…". Ninguém = "".
 */
export function typingText(names: readonly string[], action: string): string {
  if (!names.length) return '';
  const verb = names.length === 1 ? 'está' : 'estão';
  const who =
    names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} e ${names[1]}` : `${names[0]}, ${names[1]} e mais ${names.length - 2}`;
  return `${who} ${verb} ${action}…`;
}
