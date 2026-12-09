export function formatMoney(amountMinor: number, currency = 'INR', locale = 'en-IN'): string {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new TypeError('Money amount must be a safe integer in minor units');
  }
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amountMinor / 100);
}
