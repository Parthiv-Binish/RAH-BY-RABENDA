import { describe, expect, it } from 'vitest';
import { cartItemCreateSchema, cartItemUpdateSchema } from './schemas.js';
describe('cart input schemas', () => {
  it('accepts valid variant and quantity', () => expect(cartItemCreateSchema.safeParse({ variantId: '00000000-0000-4000-8000-000000000001', quantity: 2 }).success).toBe(true));
  it('rejects invalid ids, fractional quantities and extra fields', () => {
    expect(cartItemCreateSchema.safeParse({ variantId: 'bad', quantity: 1 }).success).toBe(false);
    expect(cartItemCreateSchema.safeParse({ variantId: '00000000-0000-4000-8000-000000000001', quantity: 1.5 }).success).toBe(false);
    expect(cartItemUpdateSchema.safeParse({ quantity: 2, cartId: 'forged' }).success).toBe(false);
  });
});
