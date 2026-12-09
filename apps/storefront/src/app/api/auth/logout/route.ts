import { NextRequest, NextResponse } from 'next/server';
import { clearAuthCookies } from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const expectedOrigin = process.env.AUTH_OIDC_REDIRECT_URI
    ? new URL(process.env.AUTH_OIDC_REDIRECT_URI).origin
    : request.nextUrl.origin;
  if (request.headers.get('origin') !== expectedOrigin) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  await clearAuthCookies();
  return NextResponse.json({ signedOut: true }, { headers: { 'Cache-Control': 'no-store' } });
}
