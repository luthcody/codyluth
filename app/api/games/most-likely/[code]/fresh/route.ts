import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../../lib/games/auth';
import { keepGoing } from '../../../../../../lib/games/cloudflare';
import { tokenOf } from '../../../../../../lib/games/kit/respond';
import { freshenQuestions } from '../../../../../../lib/games/most-likely/fresh';

type Context = { params: Promise<{ code: string }> };

/**
 * A player's phone asks, as a game opens, for questions this family hasn't had. It says nothing
 * back about them: they're put in the game on the server.
 */
export async function POST(req: NextRequest, { params }: Context) {
  const { code } = await params;
  const group = await requireGroup(req, code);
  if (typeof group !== 'string') return group;
  // Finishes even if the phone that asked goes to sleep. Being refused is normal: someone else asked first.
  await keepGoing(freshenQuestions(code, tokenOf(req))).catch(() => undefined);
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
