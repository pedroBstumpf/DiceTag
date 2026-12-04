import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from './id';

describe('newId', () => {
  afterEach(() => vi.restoreAllMocks());

  it('usa o randomUUID quando existe', () => {
    expect(newId()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('sem randomUUID (HTTP fora de localhost), usa o gerador criptográfico, nunca Math.random', () => {
    const random = vi.spyOn(Math, 'random');
    const original = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      const ids = new Set(Array.from({ length: 100 }, () => newId()));
      expect(ids.size).toBe(100);
      for (const id of ids) expect(id).toMatch(/^[0-9a-f]{32}$/);
      expect(random).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(globalThis.crypto, 'randomUUID', original);
      else delete (globalThis.crypto as { randomUUID?: unknown }).randomUUID;
    }
  });
});
