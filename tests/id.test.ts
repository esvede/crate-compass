import { describe, expect, it } from 'vitest';
import { newId } from '../src/core/id';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A crypto without randomUUID, as in a page served over plain http; fill decides the random bytes. */
function plainHttp(fill?: (bytes: Uint8Array<ArrayBuffer>) => void): Pick<Crypto, 'getRandomValues'> {
  return {
    getRandomValues: ((array: Uint8Array<ArrayBuffer>) => {
      if (fill) fill(array);
      else globalThis.crypto.getRandomValues(array);
      return array;
    }) as Crypto['getRandomValues'],
  };
}

describe('newId', () => {
  it('uses randomUUID when the context has it', () => {
    expect(newId({ ...plainHttp(), randomUUID: () => 'from-random-uuid' })).toBe('from-random-uuid');
  });

  it('builds a version 4 UUID without randomUUID, as over plain http', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const id = newId(plainHttp());
      expect(id).toMatch(UUID_V4);
      ids.add(id);
    }
    expect(ids.size).toBe(200);
  });

  it('sets the version and variant bits whatever the random bytes are', () => {
    expect(newId(plainHttp((b) => b.fill(0xff)))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    expect(newId(plainHttp((b) => b.fill(0)))).toBe('00000000-0000-4000-8000-000000000000');
  });
});
