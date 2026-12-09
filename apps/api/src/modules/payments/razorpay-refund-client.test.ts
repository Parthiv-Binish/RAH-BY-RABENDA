import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { createRazorpayRefund, RazorpayRefundApiError } from './razorpay-refund-client.js';

describe('Razorpay refund client', () => {
  it('creates a full/partial refund in integer paise', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      id: 'rfnd_123', payment_id: 'pay_123', amount: 25000, currency: 'INR', status: 'processed',
    }), { status: 200 }));
    const result = await createRazorpayRefund({
      keyId: 'rzp_test', keySecret: 'secret', paymentId: 'pay_123',
      amountMinor: 25000, notes: { refund_request_id: 'request-id' }, fetcher,
    });
    expect(result.status).toBe('processed');
    const [, init] = fetcher.mock.calls[0]!;
    expect(init?.headers).toMatchObject({ Authorization: `Basic ${Buffer.from('rzp_test:secret').toString('base64')}` });
    expect(JSON.parse(String(init?.body))).toMatchObject({ amount: 25000 });
  });

  it('rejects mismatched payment or amount in provider response', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      id: 'rfnd_123', payment_id: 'pay_other', amount: 25000, currency: 'INR', status: 'processed',
    }), { status: 200 }));
    await expect(createRazorpayRefund({
      keyId: 'key', keySecret: 'secret', paymentId: 'pay_123', amountMinor: 25000, notes: {}, fetcher,
    })).rejects.toBeInstanceOf(RazorpayRefundApiError);
  });

  it('marks network ambiguity with a reconciliation-required error', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('timeout'));
    await expect(createRazorpayRefund({
      keyId: 'key', keySecret: 'secret', paymentId: 'pay_123', amountMinor: 25000, notes: {}, fetcher,
    })).rejects.toThrow('reconcile before retrying');
  });
});
