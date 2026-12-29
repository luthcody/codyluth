import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** Which release of the site is live. An open page compares it with its own, to notice a newer one. */
export function GET() {
  return NextResponse.json({ build: process.env.NEXT_PUBLIC_BUILD || '' }, { headers: { 'Cache-Control': 'no-store' } });
}
