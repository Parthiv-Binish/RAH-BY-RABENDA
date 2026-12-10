import { describe, expect, it } from 'vitest';
import { isCustomerReturnPath, safeCustomerReturnTo } from './customer-auth-url.js';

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

describe('customer callback return paths', () => {
  it('recognizes exact account, checkout, orders and support destinations', () => {
    expect(isCustomerReturnPath('/account')).toBe(true);
    expect(isCustomerReturnPath('/checkout')).toBe(true);
    expect(isCustomerReturnPath('/orders/123')).toBe(true);
    expect(isCustomerReturnPath('/support')).toBe(true);
  });

  it('rejects staff and lookalike paths', () => {
    expect(isCustomerReturnPath('/admin')).toBe(false);
    expect(isCustomerReturnPath('/accounting')).toBe(false);
  });
});
