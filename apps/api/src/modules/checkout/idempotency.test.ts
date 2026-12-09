import { describe, expect, it } from 'vitest';
import { hashIdempotencyRequest } from './idempotency.js';

describe('idempotency request hashing', () => {
  it('is stable across object key order', () => {
    expect(hashIdempotencyRequest({ addressId: 'a', note: 'x' }))
      .toBe(hashIdempotencyRequest({ note: 'x', addressId: 'a' }));
  });

  it('changes when request values change', () => {
    expect(hashIdempotencyRequest({ addressId: 'a' }))
      .not.toBe(hashIdempotencyRequest({ addressId: 'b' }));
  });

  it('preserves array order', () => {
    expect(hashIdempotencyRequest({ items: ['a', 'b'] }))
      .not.toBe(hashIdempotencyRequest({ items: ['b', 'a'] }));
  });
});
