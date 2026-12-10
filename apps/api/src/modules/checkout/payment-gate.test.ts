import { describe, expect, it } from 'vitest';
import { paymentProviderBlocker } from './payment-gate.js';

describe('checkout payment provider gate', () => {
  it('blocks order placement when no payment provider is enabled', () => {
    expect(paymentProviderBlocker(false)).toEqual({
      status: 503,
      code: 'PAYMENT_PROVIDER_DISABLED',
      message: 'Order placement is unavailable until a payment provider is configured',
    });
  });

  it('allows the route to continue only when a provider is enabled', () => {
    expect(paymentProviderBlocker(true)).toBeNull();
  });
});
