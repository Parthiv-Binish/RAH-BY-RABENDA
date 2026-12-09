import { describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import { decodeOrderCursor, encodeOrderCursor } from './order-cursor.js';

describe('customer order cursor', () => {
  it('round trips a stable timestamp and id', () => {
    const input = { createdAt: new Date('2026-12-09T10:00:00.000Z'), id: '11111111-1111-4111-8111-111111111111' };
    expect(decodeOrderCursor(encodeOrderCursor(input))).toEqual({ createdAt: input.createdAt.toISOString(), id: input.id });
  });

  it('rejects malformed cursor input', () => {
    expect(decodeOrderCursor('not-a-cursor')).toBeNull();
    expect(decodeOrderCursor(Buffer.from(JSON.stringify({ createdAt: 'invalid', id: 'x' })).toString('base64url'))).toBeNull();
  });
});
