import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const allowedQueryKeys = ['q', 'category', 'department', 'limit', 'cursor'] as const;

function apiBase(): string | null {
  const configured = process.env.API_BASE_URL;
  if (!configured) return process.env.NODE_ENV === 'production' ? null : 'http://localhost:4000';
  try {
    const url = new URL(configured);
    if (url.username || url.password || url.search || url.hash) return null;
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') return null;
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Public, read-only catalogue proxy. Query keys are allow-listed; no arbitrary upstream path is accepted. */
export async function GET(request: NextRequest) {
  const base = apiBase();
  if (!base) {
    return NextResponse.json({ error: { code: 'API_NOT_CONFIGURED', message: 'Catalogue is temporarily unavailable' } }, { status: 503 });
  }

  const incoming = request.nextUrl.searchParams;
  if ([...incoming.keys()].some((key) => !(allowedQueryKeys as readonly string[]).includes(key))) {
    return NextResponse.json({ error: { code: 'INVALID_QUERY', message: 'Unsupported catalogue filter' } }, { status: 400 });
  }
  const query = new URLSearchParams();
  for (const key of allowedQueryKeys) {
    const value = incoming.get(key);
    if (value !== null) query.set(key, value);
  }
  const limit = query.get('limit');
  if (limit !== null && (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 48)) {
    return NextResponse.json({ error: { code: 'INVALID_QUERY', message: 'Catalogue page size must be between 1 and 48' } }, { status: 400 });
  }
  if ((query.get('q')?.length ?? 0) > 100 || (query.get('category')?.length ?? 0) > 100
    || (query.get('department')?.length ?? 0) > 32 || (query.get('cursor')?.length ?? 0) > 512) {
    return NextResponse.json({ error: { code: 'INVALID_QUERY', message: 'Catalogue filter is too long' } }, { status: 400 });
  }

  const target = new URL('/api/v1/catalogue/products', base);
  target.search = query.toString();
  try {
    const upstream = await fetch(target, { method: 'GET', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000) });
    const body = await upstream.arrayBuffer();
    const headers = new Headers({ 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=120' });
    const contentType = upstream.headers.get('content-type');
    if (contentType) headers.set('Content-Type', contentType);
    return new NextResponse(body, { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ error: { code: 'CATALOGUE_UNAVAILABLE', message: 'Catalogue is temporarily unavailable' } }, { status: 503 });
  }
}
