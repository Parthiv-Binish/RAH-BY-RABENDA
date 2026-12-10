import { describe, expect, it } from 'vitest';
import { safeCustomerReturnTo } from './customer-auth-url.js';

describe('safe customer login return path', () => {
  it('preserves allowed customer paths and their query/hash', () => {
    expect(safeCustomerReturnTo('/checkout?source=bag#summary')).toBe('/checkout?source=bag#summary');
    expect(safeCustomerReturnTo('/account/addresses')).toBe('/account/addresses');
  });

  it('rejects external, protocol-relative, backslash and admin destinations', () => {
    expect(safeCustomerReturnTo('https://evil.example/checkout')).toBe('/checkout');
    expect(safeCustomerReturnTo('//evil.example/checkout')).toBe('/checkout');
    expect(safeCustomerReturnTo('\\evil.example\\checkout')).toBe('/checkout');
    expect(safeCustomerReturnTo('/admin/catalogue')).toBe('/checkout');
  });

  it('normalizes path traversal before checking the allowlist', () => {
    expect(safeCustomerReturnTo('/checkout/../../admin')).toBe('/checkout');
  });
});
