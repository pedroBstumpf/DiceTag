/**
 * Junta duas edições do mesmo item do Worldbuild (função pura, sem Angular).
 *
 * `base` é o item como estava no servidor quando esta tela o leu; `local`, como ficou aqui;
 * `remote`, como está no servidor agora (outra aba, o jogador que controla o NPC, o gasto de Mana).
 * Campo por campo, entrando nos objetos: o que esta tela mudou vale; o resto vem do servidor. Se os
 * dois lados mudaram o mesmo campo, vale o local (é quem está editando). Listas e textos são um
 * valor só. `updatedAt` fica com o maior dos dois.
 */
export function mergeItem<T extends object>(base: T, local: T, remote: T): T {
  const merged = mergeValue(base, local, remote) as T;
  const times = [local, remote].map((i) => (i as { updatedAt?: unknown }).updatedAt).filter((t): t is number => typeof t === 'number');
  return times.length ? { ...merged, updatedAt: Math.max(...times) } : merged;
}

// --- Internos ------------------------------------------------------------

function mergeValue(base: unknown, local: unknown, remote: unknown): unknown {
  if (sameValue(local, base)) return remote;
  if (!isPlainObject(base) || !isPlainObject(local) || !isPlainObject(remote)) return local;
  const result: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(remote), ...Object.keys(local), ...Object.keys(base)])) {
    const value = mergeValue(base[key], local[key], remote[key]);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Igualdade por valor (objetos sem depender da ordem das chaves; listas na ordem). */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a).filter((k) => a[k] !== undefined);
    return keys.length === Object.keys(b).filter((k) => b[k] !== undefined).length && keys.every((k) => sameValue(a[k], b[k]));
  }
  return false;
}
