import { NextRequest, NextResponse } from 'next/server';
import {
  authIsConfigured, clearOidcTransaction, exchangeAuthorizationCode,
  getOidcTransaction, setAuthSession,
} from '@/lib/auth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const loginUrl = new URL('/admin/login?error=sign_in_failed', request.url);
  if (!authIsConfigured()) return NextResponse.redirect(new URL('/admin/login?error=auth_not_configured', request.url));
  const transaction = await getOidcTransaction();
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
