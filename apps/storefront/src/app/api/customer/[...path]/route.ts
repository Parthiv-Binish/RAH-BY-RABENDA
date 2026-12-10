import { NextRequest, NextResponse } from 'next/server';
import { getFreshAuthSession } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ path: string[] }> };
const apiPrefixes: Record<string, string> = {
  cart: '/api/v1/cart',
  locations: '/api/v1/master/postal-codes',
  addresses: '/api/v1/customer/addresses',
  checkout: '/api/v1/checkout',
  orders: '/api/v1/orders',
  support: '/api/v1/customer/support',
  consent: '/api/v1/customer/consent',
  privacy: '/api/v1/privacy/requests',
};

function apiBase(): string | null {
  const configured = process.env.API_BASE_URL;
  if (!configured) return process.env.NODE_ENV === 'production' ? null : 'http://localhost:4000';
  try {
    const url = new URL(configured);
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch { return null; }
}

async function proxy(request: NextRequest, context: RouteContext, method: string) {
  const session = await getFreshAuthSession();
  if (!session) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue' } }, { status: 401 });
  if (method !== 'GET' && method !== 'HEAD') {
    const expectedOrigin = process.env.AUTH_OIDC_REDIRECT_URI
      ? new URL(process.env.AUTH_OIDC_REDIRECT_URI).origin
      : request.nextUrl.origin;
    if (request.headers.get('origin') !== expectedOrigin) {
      return NextResponse.json({ error: { code: 'INVALID_ORIGIN', message: 'Request origin is not allowed' } }, { status: 403 });
    }
  }
  const { path } = await context.params;
  const prefix = path[0] ? apiPrefixes[path[0]] : undefined;
  if (!prefix || path.some((segment) => !/^[a-zA-Z0-9._~-]{1,128}$/.test(segment) || segment === '.' || segment === '..')) {
    return NextResponse.json({ error: { code: 'INVALID_PATH', message: 'Customer API path is invalid' } }, { status: 400 });
  }
  const base = apiBase();
  if (!base) return NextResponse.json({ error: { code: 'API_NOT_CONFIGURED', message: 'The private API origin is not configured securely' } }, { status: 503 });
  let body: string | undefined;
  if (method !== 'GET' && method !== 'HEAD' && method !== 'DELETE') {
    body = await request.text();
    if (new TextEncoder().encode(body).byteLength > 1_048_576) {
      return NextResponse.json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds the 1 MiB limit' } }, { status: 413 });
    }
  }
  const suffix = path.slice(1).map(encodeURIComponent).join('/');
  const target = new URL(suffix ? `${prefix}/${suffix}` : prefix, base);
  target.search = request.nextUrl.search;
  try {
    const upstream = await fetch(target, {
      method,
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        ...(body !== undefined ? { 'Content-Type': request.headers.get('content-type') ?? 'application/json' } : {}),
        ...(request.headers.get('idempotency-key') ? { 'Idempotency-Key': request.headers.get('idempotency-key')! } : {}),
      },
      ...(body !== undefined ? { body } : {}),
      cache: 'no-store',
      redirect: 'error',
    });
    const headers = new Headers({ 'Cache-Control': 'no-store' });
    const contentType = upstream.headers.get('content-type');
    if (contentType) headers.set('Content-Type', contentType);
    return new NextResponse(await upstream.arrayBuffer(), { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'Customer services are unavailable' } }, { status: 503 });
  }
}

export const GET = (request: NextRequest, context: RouteContext) => proxy(request, context, 'GET');
export const POST = (request: NextRequest, context: RouteContext) => proxy(request, context, 'POST');
export const PATCH = (request: NextRequest, context: RouteContext) => proxy(request, context, 'PATCH');
export const PUT = (request: NextRequest, context: RouteContext) => proxy(request, context, 'PUT');
export const DELETE = (request: NextRequest, context: RouteContext) => proxy(request, context, 'DELETE');
