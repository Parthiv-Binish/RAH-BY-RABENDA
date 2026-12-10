import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export function createPhoneVerificationCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

export function hashPhoneVerificationCode(secret: string, customerId: string, addressId: string, code: string): string {
  return createHmac('sha256', secret)
    .update(`rah-phone-verification:v1:${customerId}:${addressId}:${code}`)
    .digest('hex');
}

export function verifyPhoneVerificationCode(secret: string, customerId: string, addressId: string, code: string, expectedHash: string): boolean {
  if (!/^\d{6}$/.test(code) || !/^[0-9a-f]{64}$/.test(expectedHash)) return false;
  const actual = Buffer.from(hashPhoneVerificationCode(secret, customerId, addressId, code), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
