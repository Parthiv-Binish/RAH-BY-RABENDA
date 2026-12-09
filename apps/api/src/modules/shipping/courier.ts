export type CourierQuoteRequest = {
  pickupPostalCode: string;
  deliveryPostalCode: string;
  weightGrams: number;
  declaredValueMinor: number;
  paymentMode: 'PREPAID' | 'COD';
};

export type CourierQuote = {
  provider: string;
  serviceCode: string;
  serviceable: boolean;
  amountMinor: number | null;
  currency: 'INR';
  estimatedDeliveryDays: number | null;
  quoteReference: string | null;
  expiresAt: string | null;
};

export interface CourierProvider {
  readonly name: string;
  quote(request: CourierQuoteRequest): Promise<CourierQuote>;
}

export type ShippingQuoteResult =
  | { available: true; quote: CourierQuote }
  | { available: false; reason: 'PROVIDER_NOT_CONFIGURED' | 'NOT_SERVICEABLE' };

export class CourierProviderError extends Error {
  constructor(message: string) { super(message); this.name = 'CourierProviderError'; }
}

/** Fail closed: an absent or invalid provider quote can never be treated as free shipping. */
export async function requestShippingQuote(
  provider: CourierProvider | null,
  request: CourierQuoteRequest,
): Promise<ShippingQuoteResult> {
  if (!provider) return { available: false, reason: 'PROVIDER_NOT_CONFIGURED' };
  if (!/^\d{6}$/.test(request.pickupPostalCode) || !/^\d{6}$/.test(request.deliveryPostalCode)) {
    throw new TypeError('Courier quote requires valid six-digit Indian postal codes');
  }
  if (!Number.isSafeInteger(request.weightGrams) || request.weightGrams <= 0) throw new TypeError('Shipment weight must be a positive integer in grams');
  if (!Number.isSafeInteger(request.declaredValueMinor) || request.declaredValueMinor < 0) throw new TypeError('Declared value must be a non-negative integer in paise');

  const quote = await provider.quote(request);
  if (!quote.serviceable) return { available: false, reason: 'NOT_SERVICEABLE' };
  if (quote.provider !== provider.name || !quote.serviceCode || quote.currency !== 'INR'
    || quote.amountMinor === null || !Number.isSafeInteger(quote.amountMinor) || quote.amountMinor < 0
    || quote.estimatedDeliveryDays === null || !Number.isInteger(quote.estimatedDeliveryDays) || quote.estimatedDeliveryDays < 0
    || !quote.expiresAt || !Number.isFinite(Date.parse(quote.expiresAt)) || Date.parse(quote.expiresAt) <= Date.now()) {
    throw new CourierProviderError('Courier provider returned an invalid or expired quote');
  }
  return { available: true, quote };
}
