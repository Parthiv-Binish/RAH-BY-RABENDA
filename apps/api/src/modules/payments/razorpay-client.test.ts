import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { createRazorpayOrder, RazorpayApiError } from './razorpay-client.js';

describe('Razorpay order client', () => {
  it('creates an INR order using integer paise and server credentials', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      id: 'order_test_123', amount: 259900, currency: 'INR', receipt: 'RAH-ORDER-1', status: 'created',
    }), { status: 200 }));
    const result = await createRazorpayOrder({
      keyId: 'rzp_test_key', keySecret: 'secret', amountMinor: 259900, receipt: 'RAH-ORDER-1',
      notes: { internal_order_id: 'internal-id' }, fetcher,
    });
    expect(result.id).toBe('order_test_123');
    const [, init] = fetcher.mock.calls[0]!;
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      Authorization: `Basic ${Buffer.from('rzp_test_key:secret').toString('base64')}`,
    });
    expect(JSON.parse(String(init?.body))).toMatchObject({ amount: 259900, currency: 'INR' });
  });

  it('rejects invalid amounts before making a provider request', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(createRazorpayOrder({ keyId: 'key', keySecret: 'secret', amountMinor: 0, receipt: 'x', fetcher })).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects mismatched provider response totals', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      id: 'order_test_123', amount: 100, currency: 'INR',
    }), { status: 200 }));
    await expect(createRazorpayOrder({ keyId: 'key', keySecret: 'secret', amountMinor: 200, receipt: 'x', fetcher }))
      .rejects.toBeInstanceOf(RazorpayApiError);
  });

  it('does not expose provider error payloads without bounds', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      error: { description: 'Payment provider unavailable' },
    }), { status: 400 }));
    await expect(createRazorpayOrder({ keyId: 'key', keySecret: 'secret', amountMinor: 200, receipt: 'x', fetcher }))
      .rejects.toThrow('Payment provider unavailable');
  });
});
