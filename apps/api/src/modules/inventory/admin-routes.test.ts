import { describe, expect, it } from 'vitest';
import { replenishmentPolicySchema } from './admin-routes.js';

const valid = {
  warehouseId: '11111111-1111-4111-8111-111111111111',
  variantId: '22222222-2222-4222-8222-222222222222',
  reorderPointQty: 8,
  reorderQuantity: 24,
};

describe('inventory replenishment policy schema', () => {
  it('accepts explicit business-configured threshold and quantity values', () => {
    expect(replenishmentPolicySchema.safeParse(valid).success).toBe(true);
  });

  it('allows clearing both values to disable alerts for a stock item', () => {
    expect(replenishmentPolicySchema.safeParse({ ...valid, reorderPointQty: null, reorderQuantity: null }).success).toBe(true);
  });

  it('rejects partial policies and negative thresholds', () => {
    expect(replenishmentPolicySchema.safeParse({ ...valid, reorderQuantity: null }).success).toBe(false);
    expect(replenishmentPolicySchema.safeParse({ ...valid, reorderPointQty: -1 }).success).toBe(false);
  });

  it('rejects unknown fields and invalid identifiers', () => {
    expect(replenishmentPolicySchema.safeParse({ ...valid, global: true }).success).toBe(false);
    expect(replenishmentPolicySchema.safeParse({ ...valid, warehouseId: 'not-a-uuid' }).success).toBe(false);
  });
});
