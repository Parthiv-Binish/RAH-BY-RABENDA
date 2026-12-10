import { resolveApiBaseUrl } from '@/lib/api-base-url';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const base = resolveApiBaseUrl(process.env.API_BASE_URL, process.env.NODE_ENV);
    if (!base) return NextResponse.json({ error: { code: 'API_NOT_CONFIGURED', message: 'Catalogue is temporarily unavailable' } }, { status: 503 });
    const response = await fetch(`${base}/api/v1/catalogue/categories`, { cache: 'no-store' });
    const body = await response.json();
    return NextResponse.json(body, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'Catalogue API is unavailable' } }, { status: 503 });
  }
}
