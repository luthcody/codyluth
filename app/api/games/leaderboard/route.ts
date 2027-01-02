import { NextRequest } from 'next/server';
import { respond } from '../../../../lib/games/kit/respond';
import { leaderboard } from '../../../../lib/games/kit/scores';

/** ?kind=guess-who gives that game's leaderboard. */
export async function GET(req: NextRequest) {
  return respond(req, async (group) => ({ rows: await leaderboard(group, req.nextUrl.searchParams.get('kind') || '') }));
}
