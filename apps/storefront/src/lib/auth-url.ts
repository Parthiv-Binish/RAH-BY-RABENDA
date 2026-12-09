export function safeAdminReturnTo(value: string | null): string {
  if (!value || !value.startsWith('/admin/') || value.startsWith('//') || value.includes(String.fromCharCode(92))) {
    return '/admin/catalogue';
  }
  try {
    const parsed = new URL(value, 'https://rah.invalid');
    if (parsed.origin !== 'https://rah.invalid' || !parsed.pathname.startsWith('/admin/')) return '/admin/catalogue';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/admin/catalogue';
  }
}
