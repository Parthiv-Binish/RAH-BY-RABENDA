import { NextResponse } from 'next/server';
import { getFreshAuthSession } from '@/lib/auth';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getFreshAuthSession();
  if (!session) return NextResponse.json({ authenticated: false }, { headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json({
    authenticated: true,
    subject: session.subject,
    issuer: session.issuer,
    amr: session.amr,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
