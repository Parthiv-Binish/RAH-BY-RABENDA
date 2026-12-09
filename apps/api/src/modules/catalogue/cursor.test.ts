import { describe, expect, it } from 'vitest';
import { decodeProductCursor, encodeProductCursor } from './cursor.js';
describe('product cursor', () => {
  it('round-trips a valid cursor', () => { const cursor = { createdAt: '2026-12-01T10:00:00.000Z', id: '00000000-0000-4000-8000-000000000001' }; expect(decodeProductCursor(encodeProductCursor(cursor))).toEqual(cursor); });
  it('rejects malformed and invalid cursor data', () => { expect(decodeProductCursor('not-a-cursor')).toBeNull(); expect(decodeProductCursor(Buffer.from('{"id":"bad"}').toString('base64url'))).toBeNull(); });
});
