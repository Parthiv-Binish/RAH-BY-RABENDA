import { Buffer } from 'node:buffer';
import { z } from 'zod';

const razorpayOrderResponseSchema = z.object({
  id: z.string().min(1),
  amount: z.number().int().positive(),
  currency: z.string().length(3),
  receipt: z.string().nullable().optional(),
  status: z.string().optional(),
});

export type RazorpayOrder = z.infer<typeof razorpayOrderResponseSchema>;
export class RazorpayApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'RazorpayApiError';
  }
}

export async function createRazorpayOrder(input: {
  keyId: string;
  keySecret: string;
  amountMinor: number;
  receipt: string;
  notes?: Record<string, string>;
  fetcher?: typeof fetch;
}): Promise<RazorpayOrder> {
  if (!input.keyId || !input.keySecret) throw new TypeError('Razorpay credentials are not configured');
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new TypeError('Payment amount must be a positive integer in paise');
  if (!input.receipt || input.receipt.length > 40) throw new TypeError('Razorpay receipt must contain 1 to 40 characters');

  const fetcher = input.fetcher ?? fetch;
  const authorization = Buffer.from(`${input.keyId}:${input.keySecret}`).toString('base64');
  let response: Response;
  try {
    response = await fetcher('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${authorization}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: input.amountMinor, currency: 'INR', receipt: input.receipt, notes: input.notes ?? {} }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new RazorpayApiError(503, 'Payment provider is temporarily unreachable');
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null
      && 'error' in payload && typeof payload.error === 'object' && payload.error !== null
      && 'description' in payload.error && typeof payload.error.description === 'string'
      ? payload.error.description.slice(0, 240) : 'Payment provider rejected the order request';
    throw new RazorpayApiError(response.status, message);
  }
  const parsed = razorpayOrderResponseSchema.safeParse(payload);
  if (!parsed.success || parsed.data.amount !== input.amountMinor || parsed.data.currency !== 'INR') {
    throw new RazorpayApiError(502, 'Payment provider returned an invalid order response');
  }
  return parsed.data;
}
