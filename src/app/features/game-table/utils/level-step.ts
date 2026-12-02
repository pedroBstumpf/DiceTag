/**
 * Passo de nível do losango dos Aspectos e Defeitos (`LevelDiamond`): clicar em cima sobe 1, embaixo desce 1.
 * Trabalha no tamanho do nível (|valor|, de 1 a `max`) e devolve com o sinal do modo: no Defeito (`negative`),
 * subir deixa o defeito mais forte (−2 → −3). Valores antigos fora do intervalo voltam a ele.
 */

// --- Passo ---

/** Nível depois de um passo (`dir` = 1 sobe, −1 desce), limitado a 1..max, com o sinal do modo. */
export function stepLevel(value: number, dir: 1 | -1, negative: boolean, max: number): number {
  const size = Math.min(max, Math.max(1, Math.abs(value) + dir));
  return negative ? -size : size;
}

/** Se o passo muda alguma coisa (no limite, a metade do losango não responde). */
export function canStep(value: number, dir: 1 | -1, max: number): boolean {
  const size = Math.abs(value);
  return dir === 1 ? size < max : size > 1;
}
