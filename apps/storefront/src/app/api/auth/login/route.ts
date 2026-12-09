import { NextRequest, NextResponse } from 'next/server';
import { authIsConfigured, createLoginRedirect, setOidcTransaction } from '@/lib/auth';
import { safeAdminReturnTo } from '@/lib/auth-url';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  if (!authIsConfigured()) {
    return NextResponse.redirect(new URL('/admin/login?error=auth_not_configured', request.url));
  }
  try {
    const { url, transaction } = await createLoginRedirect(safeAdminReturnTo(request.nextUrl.searchParams.get('returnTo')));
    await setOidcTransaction(transaction);
    return NextResponse.redirect(url);
  } catch {
    return NextResponse.redirect(new URL('/admin/login?error=oidc_unavailable', request.url));
  }
}
