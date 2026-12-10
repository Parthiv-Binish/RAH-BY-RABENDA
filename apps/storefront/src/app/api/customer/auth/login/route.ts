import { NextRequest, NextResponse } from 'next/server';
import { authIsConfigured, createLoginRedirect, setOidcTransaction } from '@/lib/auth';
import { checkStorefrontAuthRateLimit } from '@/lib/storefront-auth-rate-limit';
import { safeCustomerReturnTo } from '@/lib/customer-auth-url';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const rate = await checkStorefrontAuthRateLimit(request, 'customer-login', 8, 60);
  if (!rate.allowed) {
    if (!rate.available) return NextResponse.json({ error: 'Authentication temporarily unavailable' }, { status: 503, headers: { 'Retry-After': '5', 'Cache-Control': 'no-store' } });
    return NextResponse.json({ error: 'Too many authentication attempts. Please wait and try again.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds), 'Cache-Control': 'no-store' } });
  }
  if (!authIsConfigured()) return NextResponse.redirect(new URL('/login?error=auth_not_configured', request.url));
  try {
    const { url, transaction } = await createLoginRedirect(safeCustomerReturnTo(request.nextUrl.searchParams.get('returnTo')));
    await setOidcTransaction(transaction);
    return NextResponse.redirect(url);
  } catch {
    return NextResponse.redirect(new URL('/login?error=oidc_unavailable', request.url));
  }
}
