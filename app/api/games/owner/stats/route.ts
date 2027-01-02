import { NextRequest, NextResponse } from 'next/server';
import { requireOwner } from '../../../../../lib/games/owner';
import { listPlays } from '../../../../../lib/games/plays';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Every game played in the last ?days= (90 unless said), for the owner's stats. */
export async function GET(req: NextRequest) {
  const refused = await requireOwner(req);
  if (refused) return refused;
  const days = Math.min(400, Math.max(1, Number(req.nextUrl.searchParams.get('days')) || 90));
  return NextResponse.json({ plays: await listPlays(Date.now() - days * DAY_MS) }, { headers: { 'Cache-Control': 'no-store' } });
}
