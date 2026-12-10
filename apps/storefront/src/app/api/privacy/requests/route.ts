import { NextRequest, NextResponse } from 'next/server';
import { getFreshAuthSession } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function apiBase(): string | null {
  const configured = process.env.API_BASE_URL;
  if (!configured) return process.env.NODE_ENV === 'production' ? null : 'http://localhost:4000';
  try {
    const url = new URL(configured);
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') return null;
    return url.origin.replace(/\/$/, '');
  } catch { return null; }
}

async function proxy(request: NextRequest, method: 'GET' | 'POST') {
  const session = await getFreshAuthSession();
  if (!session) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in is required' } }, { status: 401 });
  if (method === 'POST') {
    const expectedOrigin = process.env.AUTH_OIDC_REDIRECT_URI ? new URL(process.env.AUTH_OIDC_REDIRECT_URI).origin : request.nextUrl.origin;
    if (request.headers.get('origin') !== expectedOrigin) return NextResponse.json({ error: { code: 'INVALID_ORIGIN', message: 'Request origin is not allowed' } }, { status: 403 });
  }
  const base = apiBase();
  if (!base) return NextResponse.json({ error: { code: 'API_NOT_CONFIGURED', message: 'The private API origin is not configured securely' } }, { status: 503 });
  let body: string | undefined;
  if (method === 'POST') {
    body = await request.text();
    if (new TextEncoder().encode(body).byteLength > 16_384) return NextResponse.json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 16 KiB' } }, { status: 413 });
  }
  try {
    const upstream = await fetch(new URL('/api/v1/privacy/requests', base), {
      method,
      headers: { Authorization: `Bearer ${session.accessToken}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body } : {}),
      cache: 'no-store',
      redirect: 'error',
    });
    const headers = new Headers({ 'Cache-Control': 'no-store' });
    const contentType = upstream.headers.get('content-type');
    if (contentType) headers.set('Content-Type', contentType);
    return new NextResponse(await upstream.arrayBuffer(), { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'Privacy request service is unavailable' } }, { status: 503 });
  }
}
export const GET = (request: NextRequest) => proxy(request, 'GET');
export const POST = (request: NextRequest) => proxy(request, 'POST');
