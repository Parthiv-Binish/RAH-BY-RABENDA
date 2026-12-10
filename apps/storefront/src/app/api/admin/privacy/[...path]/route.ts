import { NextRequest, NextResponse } from 'next/server';
import { getFreshAuthSession } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type RouteContext = { params: Promise<{ path: string[] }> };

function apiBase(): string | null {
  const configured = process.env.API_BASE_URL;
  if (!configured) return process.env.NODE_ENV === 'production' ? null : 'http://localhost:4000';
  try {
    const url = new URL(configured);
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') return null;
    return url.origin.replace(/\/$/, '');
  } catch { return null; }
}

async function proxy(request: NextRequest, context: RouteContext) {
  const session = await getFreshAuthSession();
  if (!session) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in is required' } }, { status: 401 });
  const base = apiBase();
  if (!base) return NextResponse.json({ error: { code: 'API_NOT_CONFIGURED', message: 'The private API origin is not configured securely' } }, { status: 503 });
  const { path } = await context.params;
  if (!path.length || path.some((segment) => !/^[a-zA-Z0-9._~-]{1,128}$/.test(segment) || segment === '.' || segment === '..')) {
    return NextResponse.json({ error: { code: 'INVALID_PATH', message: 'Privacy API path is invalid' } }, { status: 400 });
  }
  const target = new URL(`/api/v1/admin/privacy/${path.map(encodeURIComponent).join('/')}`, base);
  target.search = request.nextUrl.search;
  try {
    const upstream = await fetch(target, {
      method: 'GET',
      headers: { Authorization: `Bearer ${session.accessToken}` },
      cache: 'no-store',
      redirect: 'error',
    });
    const headers = new Headers({ 'Cache-Control': 'no-store' });
    const contentType = upstream.headers.get('content-type');
    if (contentType) headers.set('Content-Type', contentType);
    return new NextResponse(await upstream.arrayBuffer(), { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'Privacy API is unavailable' } }, { status: 503 });
  }
}
export const GET = proxy;
