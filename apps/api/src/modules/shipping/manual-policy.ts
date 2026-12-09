export type ManualShippingQuote = {
  provider: 'MANUAL';
  quoteReference: null;
  serviceCode: string;
  amountMinor: number;
  expiresAt: string;
};

/** Build a server-owned, short-lived flat-rate quote. An unset fee is never treated as free shipping. */
export function createManualShippingQuote(
  feeMinor: number | undefined,
  serviceCode: string,
  now: Date = new Date(),
): ManualShippingQuote | null {
  if (feeMinor === undefined) return null;
  if (!Number.isSafeInteger(feeMinor) || feeMinor < 0) {
    throw new RangeError('Manual shipping fee must be a non-negative integer in paise');
  }
  if (!/^[A-Z0-9_-]{3,40}$/.test(serviceCode)) {
    throw new TypeError('Manual shipping service code is invalid');
  }
  return {
    provider: 'MANUAL',
    quoteReference: null,
    serviceCode,
    amountMinor: feeMinor,
    expiresAt: new Date(now.getTime() + 30 * 60 * 1000).toISOString(),
  };
}
