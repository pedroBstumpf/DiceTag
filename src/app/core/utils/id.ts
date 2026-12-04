/**
 * Gera um identificador único.
 * Usa crypto.randomUUID quando disponível; o reserva cobre acessos por HTTP fora de localhost
 * (ex.: testar no celular pela rede local), onde o randomUUID não existe mas o getRandomValues
 * existe. Nunca Math.random: o id não pode ser adivinhado (BACKEND_SECURITY.md §3).
 */
export const newId = (): string => globalThis.crypto.randomUUID?.() ?? fallbackId();

/** 128 bits aleatórios do gerador criptográfico, em hexadecimal. */
function fallbackId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
