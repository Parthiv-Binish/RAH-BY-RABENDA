import { describe, expect, it } from 'vitest';
import { chooseSingleWarehouse } from './warehouse-allocation.js';

const demand = [
  { variantId: 'v1', quantity: 2, weightGrams: 250 },
  { variantId: 'v2', quantity: 1, weightGrams: 500 },
];

describe('single warehouse allocation', () => {
  it('selects a warehouse that can fulfil every cart line', () => {
    const result = chooseSingleWarehouse(demand, [
      { warehouseId: 'w1', pickupPostalCode: '500081', stock: [{ variantId: 'v1', availableQuantity: 2 }] },
      { warehouseId: 'w2', pickupPostalCode: '500072', stock: [{ variantId: 'v1', availableQuantity: 3 }, { variantId: 'v2', availableQuantity: 1 }] },
    ]);
    expect(result).toEqual({
      warehouseId: 'w2', pickupPostalCode: '500072', totalWeightGrams: 1000,
      reservations: [{ variantId: 'v1', warehouseId: 'w2', quantity: 2 }, { variantId: 'v2', warehouseId: 'w2', quantity: 1 }],
    });
  });

  it('does not promise split fulfilment when no single warehouse has all items', () => {
    expect(chooseSingleWarehouse(demand, [
      { warehouseId: 'w1', pickupPostalCode: '500081', stock: [{ variantId: 'v1', availableQuantity: 2 }] },
      { warehouseId: 'w2', pickupPostalCode: '500072', stock: [{ variantId: 'v2', availableQuantity: 1 }] },
    ])).toBeNull();
  });

  it('fails closed when variant shipping weight is missing', () => {
    expect(chooseSingleWarehouse([{ variantId: 'v1', quantity: 1, weightGrams: null }], [
      { warehouseId: 'w1', pickupPostalCode: '500081', stock: [{ variantId: 'v1', availableQuantity: 1 }] },
    ])).toBeNull();
  });
});
