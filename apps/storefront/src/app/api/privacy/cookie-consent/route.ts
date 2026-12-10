import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function apiBase(): string | null {
  const configured = process.env.API_BASE_URL;
  if (!configured) return process.env.NODE_ENV === 'production' ? null : 'http://localhost:4000';
  try {
    const url = new URL(configured);
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') return null;
    return url.origin.replace(/\/$/, '');
  } catch {
    return null;
  }
}

async function proxy(request: NextRequest, method: 'GET' | 'POST') {
  if (method === 'POST' && request.headers.get('origin') !== request.nextUrl.origin) {
    return NextResponse.json(
      { error: { code: 'INVALID_ORIGIN', message: 'Request origin is not allowed' } },
      { status: 403 },
    );
  }

  const base = apiBase();
  if (!base) {
    return NextResponse.json(
      { error: { code: 'API_NOT_CONFIGURED', message: 'The private API origin is not configured securely' } },
      { status: 503 },
    );
  }

  let body: string | undefined;
  if (method === 'POST') {
    body = await request.text();
    if (new TextEncoder().encode(body).byteLength > 16_384) {
      return NextResponse.json(
        { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 16 KiB' } },
        { status: 413 },
      );
    }
  }

  try {
    const requestHeaders = new Headers({ Accept: 'application/json' });
    const cookie = request.headers.get('cookie');
    if (cookie) requestHeaders.set('Cookie', cookie);
    if (body !== undefined) requestHeaders.set('Content-Type', 'application/json');

    const upstream = await fetch(new URL('/api/v1/privacy/cookie-consent', base), {
      method,
      headers: requestHeaders,
      ...(body !== undefined ? { body } : {}),
      cache: 'no-store',
      redirect: 'error',
    });

    const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
    const contentType = upstream.headers.get('content-type');
    if (contentType) responseHeaders.set('Content-Type', contentType);

    const upstreamHeaders = upstream.headers as Headers & { getSetCookie?: () => string[] };
    const setCookies = upstreamHeaders.getSetCookie?.() ?? [upstream.headers.get('set-cookie')].filter(
      (value): value is string => Boolean(value),
    );
    for (const value of setCookies) responseHeaders.append('Set-Cookie', value);

    if ([204, 205, 304].includes(upstream.status)) {
      return new NextResponse(null, { status: upstream.status, headers: responseHeaders });
    }

    return new NextResponse(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      { error: { code: 'API_UNAVAILABLE', message: 'Cookie preference service is unavailable' } },
      { status: 503 },
    );
  }
}

export const GET = (request: NextRequest) => proxy(request, 'GET');
export const POST = (request: NextRequest) => proxy(request, 'POST');
