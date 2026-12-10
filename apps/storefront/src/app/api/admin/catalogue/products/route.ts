import { resolveApiBaseUrl } from '@/lib/api-base-url';
import { NextRequest, NextResponse } from 'next/server';
import { getFreshAuthSession } from '@/lib/auth';

export const runtime = 'nodejs';

function apiBase(): string | null {
  return resolveApiBaseUrl(process.env.API_BASE_URL, process.env.NODE_ENV);
}

export async function GET() {
  const session = await getFreshAuthSession();
  if (!session) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in is required' } }, { status: 401 });
  const base = apiBase();
  if (!base) return NextResponse.json({ error: { code: 'API_NOT_CONFIGURED', message: 'Catalogue API is not configured securely' } }, { status: 503 });
  try {
    const response = await fetch(`${base}/api/v1/admin/catalogue/products`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
      cache: 'no-store',
    });
    const body = await response.json();
    return NextResponse.json(body, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'Catalogue API is unavailable' } }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const expectedOrigin = process.env.AUTH_OIDC_REDIRECT_URI
    ? new URL(process.env.AUTH_OIDC_REDIRECT_URI).origin
    : request.nextUrl.origin;
  if (request.headers.get('origin') !== expectedOrigin) {
    return NextResponse.json({ error: { code: 'INVALID_ORIGIN', message: 'Request origin is not allowed' } }, { status: 403 });
  }
  const session = await getFreshAuthSession();
  if (!session) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in is required' } }, { status: 401 });
  let payload: unknown;
  try { payload = await request.json(); }
  catch { return NextResponse.json({ error: { code: 'INVALID_JSON', message: 'Request body must be JSON' } }, { status: 400 }); }
  const base = apiBase();
  if (!base) return NextResponse.json({ error: { code: 'API_NOT_CONFIGURED', message: 'Catalogue API is not configured securely' } }, { status: 503 });
  try {
    const response = await fetch(`${base}/api/v1/admin/catalogue/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    const body = await response.json();
    return NextResponse.json(body, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'Catalogue API is unavailable' } }, { status: 503 });
  }
}
