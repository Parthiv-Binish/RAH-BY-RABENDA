import { describe, expect, it } from 'vitest';
import { createManualShippingQuote } from './manual-policy.js';

describe('createManualShippingQuote', () => {
  it('fails closed when the business has not configured a fee', () => {
    expect(createManualShippingQuote(undefined, 'MANUAL_STANDARD')).toBeNull();
  });

  it('creates an INR paise quote with a 30 minute expiry', () => {
    const now = new Date('2026-12-10T10:00:00.000Z');
    expect(createManualShippingQuote(9900, 'MANUAL_STANDARD', now)).toEqual({
      provider: 'MANUAL',
      quoteReference: null,
      serviceCode: 'MANUAL_STANDARD',
      amountMinor: 9900,
      expiresAt: '2026-12-10T10:30:00.000Z',
    });
  });

  it('allows free shipping only when zero is explicitly configured', () => {
    expect(createManualShippingQuote(0, 'MANUAL_FREE')?.amountMinor).toBe(0);
  });

  it('rejects invalid amounts and service codes', () => {
    expect(() => createManualShippingQuote(-1, 'MANUAL_STANDARD')).toThrow(RangeError);
    expect(() => createManualShippingQuote(1.5, 'MANUAL_STANDARD')).toThrow(RangeError);
    expect(() => createManualShippingQuote(100, 'bad code')).toThrow(TypeError);
  });
});
