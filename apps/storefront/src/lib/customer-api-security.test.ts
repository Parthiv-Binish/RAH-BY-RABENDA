import { describe, expect, it } from 'vitest';
import { isAllowedCustomerMutationOrigin, resolveCustomerApiPath } from './customer-api-security.js';

describe('customer API path allowlist', () => {
  it('resolves only the supported customer API namespaces', () => {
    expect(resolveCustomerApiPath(['cart', 'items'])).toBe('/api/v1/cart/items');
    expect(resolveCustomerApiPath(['checkout', 'place-order'])).toBe('/api/v1/checkout/place-order');
    expect(resolveCustomerApiPath(['payments', 'razorpay', 'orders', '00000000-0000-4000-8000-000000000000'])).toBe('/api/v1/payments/razorpay/orders/00000000-0000-4000-8000-000000000000');
    expect(resolveCustomerApiPath(['payments', 'razorpay', 'verify'])).toBe('/api/v1/payments/razorpay/verify');
    expect(resolveCustomerApiPath(['locations'])).toBe('/api/v1/master/postal-codes');
    expect(resolveCustomerApiPath(['verification', 'phone', 'request'])).toBe('/api/v1/customer/verification/phone/request');
  });

  it('rejects unsupported namespaces and path traversal segments', () => {
    expect(resolveCustomerApiPath(['admin', 'catalogue'])).toBeNull();
    expect(resolveCustomerApiPath([])).toBeNull();
    expect(resolveCustomerApiPath(['cart', '..', 'admin'])).toBeNull();
    expect(resolveCustomerApiPath(['cart', '%2e%2e'])).toBeNull();
    expect(resolveCustomerApiPath(['cart', 'has space'])).toBeNull();
    expect(resolveCustomerApiPath(['payments', 'razorpay', 'webhook'])).toBeNull();
    expect(resolveCustomerApiPath(['payments', 'razorpay', 'orders', 'not-a-uuid'])).toBeNull();
    expect(resolveCustomerApiPath(['payments', 'razorpay', 'verify', 'extra'])).toBeNull();
  });
});

describe('customer mutation origin guard', () => {
  it('accepts only the configured OIDC redirect origin', () => {
    expect(isAllowedCustomerMutationOrigin('https://shop.example', 'https://shop.example/api/auth/callback', 'https://other.example')).toBe(true);
    expect(isAllowedCustomerMutationOrigin('https://evil.example', 'https://shop.example/api/auth/callback', 'https://other.example')).toBe(false);
  });

  it('uses the request origin only when no redirect URI is configured', () => {
    expect(isAllowedCustomerMutationOrigin('https://shop.example', undefined, 'https://shop.example')).toBe(true);
    expect(isAllowedCustomerMutationOrigin(null, undefined, 'https://shop.example')).toBe(false);
  });

  it('fails closed for a malformed redirect URI', () => {
    expect(isAllowedCustomerMutationOrigin('https://shop.example', 'not a URL', 'https://shop.example')).toBe(false);
  });
});
