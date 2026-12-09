export type ExistingPaymentAttempt = {
  status: string;
  providerOrderId: string | null;
  amountMinor: number;
  attemptCount: number;
};
export type PaymentAttemptDecision = 'CREATE_FIRST' | 'REUSE_PENDING' | 'CREATE_RETRY' | 'CONFLICT';

export function decidePaymentAttempt(
  existing: ExistingPaymentAttempt | null,
  expectedAmountMinor: number,
): PaymentAttemptDecision {
  if (!Number.isSafeInteger(expectedAmountMinor) || expectedAmountMinor <= 0) return 'CONFLICT';
  if (!existing) return 'CREATE_FIRST';
  if (existing.amountMinor !== expectedAmountMinor) return 'CONFLICT';
  if (existing.status === 'PENDING' && existing.providerOrderId) return 'REUSE_PENDING';
  if ((existing.status === 'FAILED' || existing.status === 'CANCELLED') && existing.attemptCount < 3) return 'CREATE_RETRY';
  return 'CONFLICT';
}
