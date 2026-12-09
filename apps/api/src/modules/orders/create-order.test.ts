import { describe, expect, it } from 'vitest';
import { calculateOrderTotals } from './create-order.js';

describe('order totals', () => {
  it('calculates order totals in integer paise', () => {
    expect(calculateOrderTotals([
      { quantity: 2, unitPriceMinor: 10000, discountMinor: 1000, taxMinor: 1800 },
      { quantity: 1, unitPriceMinor: 5000, discountMinor: 0, taxMinor: 900 },
    ], 8500, 'EXCLUSIVE')).toEqual({
      subtotalMinor: 25000, discountMinor: 1000, taxMinor: 2700,
      itemsTotalMinor: 26700, shippingMinor: 8500, grandTotalMinor: 35200,
    });
  });

  it('does not add included GST twice to the grand total', () => {\n    expect(calculateOrderTotals([{ quantity: 1, unitPriceMinor: 11800, discountMinor: 0, taxMinor: 1800 }], 500, 'INCLUSIVE'))\n      .toMatchObject({ subtotalMinor: 11800, taxMinor: 1800, itemsTotalMinor: 11800, grandTotalMinor: 12300 });\n  });\n\n  it('rejects empty orders and invalid amounts', () => {
    expect(() => calculateOrderTotals([], 0)).toThrow();
    expect(() => calculateOrderTotals([{ quantity: 1, unitPriceMinor: 100, discountMinor: 101, taxMinor: 0 }], 0)).toThrow();
    expect(() => calculateOrderTotals([{ quantity: 11, unitPriceMinor: 100, discountMinor: 0, taxMinor: 0 }], 0)).toThrow();
  });

  it('rejects totals outside safe integer bounds', () => {
    expect(() => calculateOrderTotals([
      { quantity: 10, unitPriceMinor: Number.MAX_SAFE_INTEGER, discountMinor: 0, taxMinor: 0 },
    ], 0)).toThrow();
  });
});
