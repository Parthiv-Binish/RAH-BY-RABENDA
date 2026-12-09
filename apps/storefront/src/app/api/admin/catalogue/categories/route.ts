import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const base = (process.env.API_BASE_URL ?? 'http://localhost:4000').replace(/\\/$/, '');
    const response = await fetch(`${base}/api/v1/catalogue/categories`, { cache: 'no-store' });
    const body = await response.json();
    return NextResponse.json(body, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'Catalogue API is unavailable' } }, { status: 503 });
  }
}
