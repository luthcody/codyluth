import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../../lib/games/auth';
import { keepGoing } from '../../../../../../lib/games/cloudflare';
import { sortFibs } from '../../../../../../lib/games/fibs/sort';
import { tokenOf } from '../../../../../../lib/games/kit/respond';

type Context = { params: Promise<{ code: string }> };

/**
 * A player's phone asks for the round's answers to be sorted, so that two that mean the same
 * become one. It says nothing back about them: the game moves on to the vote when it's done.
 */
export async function POST(req: NextRequest, { params }: Context) {
  const { code } = await params;
  const group = await requireGroup(req, code);
  if (typeof group !== 'string') return group;
  // Finishes even if the phone that asked goes to sleep. Being refused is normal: someone else asked first.
  await keepGoing(sortFibs(code, tokenOf(req))).catch(() => undefined);
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
