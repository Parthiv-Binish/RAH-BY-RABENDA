export type GstBreakdown = {
  taxableMinor: number;
  taxMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  grossMinor: number;
};

/** Parse a percentage (for example "5.00") into basis points without floating point arithmetic. */
export function gstRateToBasisPoints(rate: string): bigint {
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(rate)) throw new TypeError('GST rate must be a percentage with at most two decimal places');
  const [whole = '0', fraction = ''] = rate.split('.');
  const basisPoints = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0') || '0');
  if (basisPoints > 10_000n) throw new RangeError('GST rate cannot exceed 100 percent');
  return basisPoints;
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n || numerator < 0n) throw new RangeError('GST calculation inputs are out of range');
  return (numerator + denominator / 2n) / denominator;
}

function toSafeMinor(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('GST amount exceeds the supported integer range');
  return Number(value);
}

/**
 * Calculates standard GST on one discounted line amount in integer paise.
 * Inclusive mode treats the input as gross; exclusive mode treats it as taxable value.
 * Cess, exemptions, reverse charge and special schemes require separate approved rules.
 */
export function calculateGst(input: {
  amountMinor: number;
  gstRate: string;
  priceTaxMode: 'INCLUSIVE' | 'EXCLUSIVE';
  intraState: boolean;
}): GstBreakdown {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0) throw new TypeError('Amount must be a non-negative integer in paise');
  const rate = gstRateToBasisPoints(input.gstRate);
  const amount = BigInt(input.amountMinor);
  const tax = input.priceTaxMode === 'INCLUSIVE'
    ? amount - roundHalfUp(amount * 10_000n, 10_000n + rate)
    : roundHalfUp(amount * rate, 10_000n);
  const taxable = input.priceTaxMode === 'INCLUSIVE' ? amount - tax : amount;
  const cgst = input.intraState ? tax / 2n : 0n;
  const sgst = input.intraState ? tax - cgst : 0n;
  const igst = input.intraState ? 0n : tax;
  const gross = input.priceTaxMode === 'INCLUSIVE' ? amount : amount + tax;
  return {
    taxableMinor: toSafeMinor(taxable),
    taxMinor: toSafeMinor(tax),
    cgstMinor: toSafeMinor(cgst),
    sgstMinor: toSafeMinor(sgst),
    igstMinor: toSafeMinor(igst),
    grossMinor: toSafeMinor(gross),
  };
}
