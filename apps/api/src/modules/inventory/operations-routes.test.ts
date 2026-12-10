import { describe, expect, it } from 'vitest';
import {
  adjustmentSchema,
  transferSchema,
  receiveTransferSchema,
  countCreateSchema,
  countSubmitSchema,
} from './operations-routes.js';

const warehouseA = '11111111-1111-4111-8111-111111111111';
const warehouseB = '22222222-2222-4222-8222-222222222222';
const variantA = '33333333-3333-4333-8333-333333333333';

describe('inventory operations request validation', () => {
  it('accepts a reasoned, idempotent adjustment', () => {
    expect(adjustmentSchema.safeParse({
      warehouseId: warehouseA,
      variantId: variantA,
      quantityDelta: 4,
      reasonCode: 'RECOUNT_CORRECTION',
      idempotencyKey: 'adjustment-request-0001',
    }).success).toBe(true);
  });

  it('rejects zero adjustments, short keys and unknown fields', () => {
    expect(adjustmentSchema.safeParse({
      warehouseId: warehouseA, variantId: variantA, quantityDelta: 0,
      reasonCode: 'COUNT', idempotencyKey: 'adjustment-request-0001',
    }).success).toBe(false);
    expect(adjustmentSchema.safeParse({
      warehouseId: warehouseA, variantId: variantA, quantityDelta: 1,
      reasonCode: 'COUNT', idempotencyKey: 'short',
    }).success).toBe(false);
    expect(adjustmentSchema.safeParse({
      warehouseId: warehouseA, variantId: variantA, quantityDelta: 1,
      reasonCode: 'COUNT', idempotencyKey: 'adjustment-request-0001', actorId: 'spoofed',
    }).success).toBe(false);
  });

  it('rejects transfers to the same warehouse and empty item lists', () => {
    expect(transferSchema.safeParse({
      idempotencyKey: 'transfer-request-000001', idempotencyKey: 'transfer-request-000001', sourceWarehouseId: warehouseA, destinationWarehouseId: warehouseA,
      reason: 'Rebalance', items: [{ variantId: variantA, quantity: 2 }],
    }).success).toBe(false);
    expect(transferSchema.safeParse({
      idempotencyKey: 'transfer-request-000001', sourceWarehouseId: warehouseA, destinationWarehouseId: warehouseB,
      reason: 'Rebalance', items: [],
    }).success).toBe(false);
  });

  it('requires non-negative receipt quantities and a reason', () => {
    expect(receiveTransferSchema.safeParse({
      destinationWarehouseId: warehouseB, items: [{ variantId: variantA, receivedQuantity: 2 }], reason: 'Received in full',
    }).success).toBe(true);
    expect(receiveTransferSchema.safeParse({
      destinationWarehouseId: warehouseB, items: [{ variantId: variantA, receivedQuantity: -1 }], reason: 'Received in full',
    }).success).toBe(false);
  });

  it('requires cycle count lines and physical quantities', () => {
    expect(countCreateSchema.safeParse({ idempotencyKey: 'cycle-count-request-001', warehouseId: warehouseA, variantIds: [variantA] }).success).toBe(true);
    expect(countSubmitSchema.safeParse({
      warehouseId: warehouseA, items: [{ variantId: variantA, countedQuantity: 0, reasonCode: 'ZERO_COUNT' }],
    }).success).toBe(true);
    expect(countSubmitSchema.safeParse({ warehouseId: warehouseA, items: [] }).success).toBe(false);
  });
});
