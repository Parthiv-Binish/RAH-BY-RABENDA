const apiPrefixes: Record<string, string> = {
  cart: '/api/v1/cart',
  locations: '/api/v1/master/postal-codes',
  addresses: '/api/v1/customer/addresses',
  verification: '/api/v1/customer/verification',
  checkout: '/api/v1/checkout',
  payments: '/api/v1/payments',
  orders: '/api/v1/orders',
  support: '/api/v1/customer/support',
  consent: '/api/v1/customer/consent',
  privacy: '/api/v1/privacy/requests',
};

export function resolveCustomerApiPath(path: string[]): string | null {
  const prefix = path[0] ? apiPrefixes[path[0]] : undefined;
  if (!prefix || path.some((segment) => !/^[a-zA-Z0-9._~-]{1,128}$/.test(segment) || segment === '.' || segment === '..')) return null;
  if (path[0] === 'payments') {
    const isVerify = path.length === 3 && path[1] === 'razorpay' && path[2] === 'verify';
    const isOrder = path.length === 4 && path[1] === 'razorpay' && path[2] === 'orders'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(path[3] ?? '');
    if (!isVerify && !isOrder) return null;
  }
  const suffix = path.slice(1).map(encodeURIComponent).join('/');
  return suffix ? `${prefix}/${suffix}` : prefix;
}

export function isAllowedCustomerMutationOrigin(
  origin: string | null,
  oidcRedirectUri: string | undefined,
  requestOrigin: string,
): boolean {
  try {
    const expectedOrigin = oidcRedirectUri ? new URL(oidcRedirectUri).origin : requestOrigin;
    return origin === expectedOrigin;
  } catch {
    return false;
  }
}
