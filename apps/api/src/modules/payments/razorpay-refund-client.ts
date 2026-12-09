import { Buffer } from 'node:buffer';
import { z } from 'zod';

const refundResponseSchema = z.object({
  id: z.string().min(1),
  payment_id: z.string().min(1),
  amount: z.number().int().positive(),
  currency: z.literal('INR'),
  status: z.enum(['pending','processed','failed']),
});

export type RazorpayRefund = z.infer<typeof refundResponseSchema>;
export class RazorpayRefundApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message); this.name = 'RazorpayRefundApiError';
  }
}

export async function createRazorpayRefund(input: {
  keyId: string;
  keySecret: string;
  paymentId: string;
  amountMinor: number;
  notes: Record<string, string>;
  fetcher?: typeof fetch;
}): Promise<RazorpayRefund> {
  if (!input.keyId || !input.keySecret) throw new TypeError('Razorpay credentials are not configured');
  if (!input.paymentId || input.paymentId.length > 120) throw new TypeError('Razorpay payment ID is invalid');
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new TypeError('Refund amount must be a positive integer in paise');
  const fetcher = input.fetcher ?? fetch;
  const authorization = Buffer.from(`${input.keyId}:${input.keySecret}`).toString('base64');
  let response: Response;
  try {
    response = await fetcher(`https://api.razorpay.com/v1/payments/${encodeURIComponent(input.paymentId)}/refund`, {
      method: 'POST',
      headers: { Authorization: `Basic ${authorization}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: input.amountMinor, notes: input.notes }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Network timeout is ambiguous: the provider may have accepted the refund.
    throw new RazorpayRefundApiError(503, 'Refund provider response is unknown; reconcile before retrying');
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null
      && 'error' in payload && typeof payload.error === 'object' && payload.error !== null
      && 'description' in payload.error && typeof payload.error.description === 'string'
      ? payload.error.description.slice(0, 240) : 'Payment provider rejected the refund request';
    throw new RazorpayRefundApiError(response.status, message);
  }
  const parsed = refundResponseSchema.safeParse(payload);
  if (!parsed.success || parsed.data.payment_id !== input.paymentId || parsed.data.amount !== input.amountMinor) {
    throw new RazorpayRefundApiError(502, 'Payment provider returned an invalid refund response; reconcile before retrying');
  }
  return parsed.data;
}
