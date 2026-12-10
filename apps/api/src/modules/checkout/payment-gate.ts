export type PaymentProviderBlocker = {
  status: 503;
  code: 'PAYMENT_PROVIDER_DISABLED';
  message: string;
};

export function paymentProviderBlocker(enabled: boolean): PaymentProviderBlocker | null {
  return enabled ? null : {
    status: 503,
    code: 'PAYMENT_PROVIDER_DISABLED',
    message: 'Order placement is unavailable until a payment provider is configured',
  };
}
