import { describe, expect, it } from 'vitest';
import { remainingReturnQuantity } from './return-quantities';

describe('remainingReturnQuantity', () => {
  it('subtracts quantities in active return requests', () => {
    expect(remainingReturnQuantity('item-a', 5, [
      { status: 'REQUESTED', items: [{ orderItemId: 'item-a', quantity: 2 }] },
      { status: 'APPROVED', items: [{ orderItemId: 'item-a', quantity: 1 }] },
    ])).toBe(2);
  });

  it('releases quantities from rejected and cancelled requests', () => {
    expect(remainingReturnQuantity('item-a', 3, [
      { status: 'REJECTED', items: [{ orderItemId: 'item-a', quantity: 2 }] },
      { status: 'CANCELLED', items: [{ orderItemId: 'item-a', quantity: 1 }] },
    ])).toBe(3);
  });

  it('never returns a negative remaining quantity', () => {
    expect(remainingReturnQuantity('item-a', 2, [
      { status: 'REQUESTED', items: [{ orderItemId: 'item-a', quantity: 3 }] },
    ])).toBe(0);
  });
});
