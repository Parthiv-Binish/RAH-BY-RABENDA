import { checkStorefrontAuthRateLimit } from '@/lib/storefront-auth-rate-limit';
import { NextRequest, NextResponse } from 'next/server';
import {
  authIsConfigured, clearOidcTransaction, exchangeAuthorizationCode,
  getOidcTransaction, setAuthSession,
} from '@/lib/auth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const rate = await checkStorefrontAuthRateLimit(request, 'oidc-callback', 30, 60);
  if (!rate.allowed) {
    if (!rate.available) return NextResponse.json({ error: 'Authentication temporarily unavailable' }, { status: 503, headers: { 'Retry-After': '5', 'Cache-Control': 'no-store' } });
    return NextResponse.json({ error: 'Too many authentication callbacks. Please try again later.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds), 'Cache-Control': 'no-store' } });
  }
  const transaction = await getOidcTransaction();
  const isCustomerReturn = transaction?.returnTo.startsWith('/checkout') || transaction?.returnTo.startsWith('/account/') || transaction?.returnTo.startsWith('/support');
  const failurePath = isCustomerReturn ? `${transaction?.returnTo ?? '/checkout'}?error=sign_in_failed` : '/admin/login?error=sign_in_failed';
  const loginUrl = new URL(failurePath, request.url);
  if (!authIsConfigured()) return NextResponse.redirect(new URL(isCustomerReturn ? `${transaction?.returnTo ?? '/checkout'}?error=auth_not_configured` : '/admin/login?error=auth_not_configured', request.url));
  if (!transaction || request.nextUrl.searchParams.has('error')) {
    await clearOidcTransaction();
    return NextResponse.redirect(loginUrl);
  }
  try {
    const callbackUrl = new URL(process.env.AUTH_OIDC_REDIRECT_URI!);
    callbackUrl.search = request.nextUrl.search;
    const session = await exchangeAuthorizationCode(callbackUrl, transaction);
    await setAuthSession(session);
    await clearOidcTransaction();
    return NextResponse.redirect(new URL(transaction.returnTo, request.url));
  } catch {
    await clearOidcTransaction();
    return NextResponse.redirect(loginUrl);
  }
}
