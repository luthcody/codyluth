import { NextRequest, NextResponse } from 'next/server';
import { makePass, requireGroup } from '../../../../../lib/games/auth';

/** What a signed-in screen puts in its QR codes, so a phone that scans one doesn't have to type anything. */
export async function GET(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  return NextResponse.json({ pass: await makePass(group, req.nextUrl.searchParams.get('room')) }, { headers: { 'Cache-Control': 'no-store' } });
}
