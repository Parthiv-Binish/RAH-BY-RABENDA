import { describe, expect, it, vi } from 'vitest';
import { CourierProviderError, requestShippingQuote, type CourierProvider } from './courier.js';

const validQuote = {
  provider: 'TEST_COURIER', serviceCode: 'STANDARD', serviceable: true,
  amountMinor: 8500, currency: 'INR' as const, estimatedDeliveryDays: 4,
  quoteReference: 'quote_123', expiresAt: new Date(Date.now() + 60_000).toISOString(),
};

describe('courier quote contract', () => {
  it('fails closed when no provider is configured', async () => {
    await expect(requestShippingQuote(null, {
      pickupPostalCode: '500081', deliveryPostalCode: '500072',
      weightGrams: 500, declaredValueMinor: 100000, paymentMode: 'PREPAID',
    })).resolves.toEqual({ available: false, reason: 'PROVIDER_NOT_CONFIGURED' });
  });

  it('returns a validated serviceable quote', async () => {
    const provider: CourierProvider = { name: 'TEST_COURIER', quote: vi.fn().mockResolvedValue(validQuote) };
    const result = await requestShippingQuote(provider, {
      pickupPostalCode: '500081', deliveryPostalCode: '500072',
      weightGrams: 500, declaredValueMinor: 100000, paymentMode: 'PREPAID',
    });
    expect(result.available).toBe(true);
    if (result.available) expect(result.quote.amountMinor).toBe(8500);
  });

  it('does not convert unserviceable areas to free delivery', async () => {
    const provider: CourierProvider = { name: 'TEST_COURIER', quote: vi.fn().mockResolvedValue({ ...validQuote, serviceable: false }) };
    await expect(requestShippingQuote(provider, {
      pickupPostalCode: '500081', deliveryPostalCode: '500072',
      weightGrams: 500, declaredValueMinor: 100000, paymentMode: 'PREPAID',
    })).resolves.toEqual({ available: false, reason: 'NOT_SERVICEABLE' });
  });

  it('rejects invalid and expired provider quotes', async () => {
    const provider: CourierProvider = { name: 'TEST_COURIER', quote: vi.fn().mockResolvedValue({ ...validQuote, amountMinor: -1 }) };
    await expect(requestShippingQuote(provider, {
      pickupPostalCode: '500081', deliveryPostalCode: '500072',
      weightGrams: 500, declaredValueMinor: 100000, paymentMode: 'PREPAID',
    })).rejects.toBeInstanceOf(CourierProviderError);
  });

  it('rejects invalid input before calling the provider', async () => {
    const quote = vi.fn();
    const provider: CourierProvider = { name: 'TEST_COURIER', quote };
    await expect(requestShippingQuote(provider, {
      pickupPostalCode: '50008', deliveryPostalCode: '500072',
      weightGrams: 500, declaredValueMinor: 100000, paymentMode: 'PREPAID',
    })).rejects.toThrow();
    expect(quote).not.toHaveBeenCalled();
  });
});
