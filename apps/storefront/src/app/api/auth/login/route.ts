import { NextRequest, NextResponse } from 'next/server';
import { authIsConfigured, createLoginRedirect, setOidcTransaction } from '@/lib/auth';

export const runtime = 'nodejs';

function safeReturnTo(value: string | null): string {
  if (!value || !value.startsWith('/admin/') || value.startsWith('//') || value.includes(String.fromCharCode(92))) return '/admin/catalogue';
  return value;
}

export async function GET(request: NextRequest) {
  if (!authIsConfigured()) {
    return NextResponse.redirect(new URL('/admin/login?error=auth_not_configured', request.url));
  }
  try {
    const { url, transaction } = await createLoginRedirect(safeReturnTo(request.nextUrl.searchParams.get('returnTo')));
    await setOidcTransaction(transaction);
    return NextResponse.redirect(url);
  } catch {
    return NextResponse.redirect(new URL('/admin/login?error=oidc_unavailable', request.url));
  }
}
