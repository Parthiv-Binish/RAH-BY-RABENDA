import { describe, expect, it } from 'vitest';
import { auditQuerySchema } from './admin-routes.js';

describe('audit history query validation', () => {
  it('accepts bounded filters and offset-aware date ranges', () => {
    expect(auditQuerySchema.safeParse({
      action: 'PRODUCT', entityType: 'PRODUCT', entityId: 'product-id',
      from: '2026-12-01T00:00:00+05:30', to: '2026-12-10T23:59:59+05:30', limit: '100',
    }).success).toBe(true);
  });

  it('rejects oversized limits, invalid timestamps and reversed ranges', () => {
    expect(auditQuerySchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(auditQuerySchema.safeParse({ from: 'yesterday' }).success).toBe(false);
    expect(auditQuerySchema.safeParse({
      from: '2026-12-10T00:00:00Z', to: '2026-12-09T00:00:00Z',
    }).success).toBe(false);
  });

  it('rejects unexpected filter properties', () => {
    expect(auditQuerySchema.safeParse({ actorPassword: 'secret' }).success).toBe(false);
  });
});
