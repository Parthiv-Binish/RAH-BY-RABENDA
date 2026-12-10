import { describe, expect, it } from 'vitest';
import { createPhoneVerificationCode, hashPhoneVerificationCode, verifyPhoneVerificationCode } from './phone-verification.js';

describe('customer phone verification OTP', () => {
  const secret = 'a'.repeat(64);
  const customerId = 'customer-1';
  const addressId = 'address-1';
  it('generates a six digit code', () => { expect(createPhoneVerificationCode()).toMatch(/^\d{6}$/); });
  it('binds a code to its customer and address', () => {
    const code = '123456';
    const hash = hashPhoneVerificationCode(secret, customerId, addressId, code);
    expect(verifyPhoneVerificationCode(secret, customerId, addressId, code, hash)).toBe(true);
    expect(verifyPhoneVerificationCode(secret, 'another-customer', addressId, code, hash)).toBe(false);
    expect(verifyPhoneVerificationCode(secret, customerId, 'another-address', code, hash)).toBe(false);
    expect(verifyPhoneVerificationCode(secret, customerId, addressId, '123457', hash)).toBe(false);
  });
  it('rejects malformed codes and hashes', () => { expect(verifyPhoneVerificationCode(secret, customerId, addressId, '12345', 'invalid')).toBe(false); });
});
