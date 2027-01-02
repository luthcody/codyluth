import { NextRequest, NextResponse } from 'next/server';
import { hasGame, noGame, requireGroup } from '../../../../../lib/games/auth';
import { GameError } from '../../../../../lib/games/kit/store';
import { tokenOf } from '../../../../../lib/games/kit/respond';
import { ideasFor } from '../../../../../lib/games/telephone/ideas';

/** A player's phone asks for ideas to write, ones this family hasn't been offered before: { code }. */
export async function POST(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  const body = await req.json().catch(() => null);
  const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase().slice(0, 8) : '';
  if (!(await hasGame(group, code))) return noGame();
  try {
    return NextResponse.json({ ideas: await ideasFor(group, code, tokenOf(req)) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof GameError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
