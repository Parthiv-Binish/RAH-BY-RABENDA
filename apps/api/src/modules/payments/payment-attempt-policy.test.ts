import { describe, expect, it } from 'vitest';
import { decidePaymentAttempt } from './payment-attempt-policy.js';

describe('Razorpay payment attempt retry policy', () => {
  it('creates the first attempt when no prior transaction exists', () => {
    expect(decidePaymentAttempt(null, 25000)).toBe('CREATE_FIRST');
  });
  it('reuses an open pending provider order for safe idempotent retries', () => {
    expect(decidePaymentAttempt({ status: 'PENDING', providerOrderId: 'order_1', amountMinor: 25000, attemptCount: 1 }, 25000)).toBe('REUSE_PENDING');
  });
  it('creates a new attempt after a failed or cancelled payment within the limit', () => {
    expect(decidePaymentAttempt({ status: 'FAILED', providerOrderId: 'order_1', amountMinor: 25000, attemptCount: 1 }, 25000)).toBe('CREATE_RETRY');
    expect(decidePaymentAttempt({ status: 'CANCELLED', providerOrderId: 'order_2', amountMinor: 25000, attemptCount: 2 }, 25000)).toBe('CREATE_RETRY');
  });
  it('blocks retries after an authorized attempt, amount change or three attempts', () => {
    expect(decidePaymentAttempt({ status: 'AUTHORIZED', providerOrderId: 'order_3', amountMinor: 25000, attemptCount: 1 }, 25000)).toBe('CONFLICT');
    expect(decidePaymentAttempt({ status: 'FAILED', providerOrderId: 'order_4', amountMinor: 25000, attemptCount: 2 }, 26000)).toBe('CONFLICT');
    expect(decidePaymentAttempt({ status: 'FAILED', providerOrderId: 'order_5', amountMinor: 25000, attemptCount: 3 }, 25000)).toBe('CONFLICT');
  });
  it('does not reuse a pending record without a provider order id', () => {
    expect(decidePaymentAttempt({ status: 'PENDING', providerOrderId: null, amountMinor: 25000, attemptCount: 1 }, 25000)).toBe('CONFLICT');
  });
});
