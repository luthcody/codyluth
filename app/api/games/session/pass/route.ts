import { NextRequest, NextResponse } from 'next/server';
import { makePass, requireFamily } from '../../../../../lib/games/auth';

export const runtime = 'edge';

/** What a signed-in screen puts in its QR codes, so a phone that scans one doesn't have to type anything. */
export async function GET(req: NextRequest) {
  return (
    (await requireFamily(req)) ||
    NextResponse.json({ pass: await makePass(req.nextUrl.searchParams.get('room')) }, { headers: { 'Cache-Control': 'no-store' } })
  );
}
