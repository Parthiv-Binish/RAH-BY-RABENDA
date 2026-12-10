export function safeCustomerReturnTo(value: string | null): string {
  if (!value || value.startsWith('//') || value.includes(String.fromCharCode(92))) return '/checkout';
  try {
    const parsed = new URL(value, 'https://rah.invalid');
    if (parsed.origin !== 'https://rah.invalid') return '/checkout';
    const allowed = ['/checkout', '/orders', '/account', '/support'];
    if (!allowed.some((prefix) => parsed.pathname === prefix || parsed.pathname.startsWith(prefix + '/'))) return '/checkout';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/checkout';
  }
}

export function isCustomerReturnPath(path: string): boolean {
  return ['/checkout', '/account', '/orders', '/support'].some((prefix) => path === prefix || path.startsWith(prefix + '/'));
}
