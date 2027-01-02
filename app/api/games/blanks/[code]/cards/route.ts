import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../../lib/games/auth';
import { restock } from '../../../../../../lib/games/blanks/fresh';
import { keepGoing } from '../../../../../../lib/games/cloudflare';
import { tokenOf } from '../../../../../../lib/games/kit/respond';

type Context = { params: Promise<{ code: string }> };

/**
 * A player's phone asks for the game's piles to be topped up with cards this family hasn't had.
 * It says nothing back about them: they're put in the game on the server.
 */
export async function POST(req: NextRequest, { params }: Context) {
  const { code } = await params;
  const group = await requireGroup(req, code);
  if (typeof group !== 'string') return group;
  // Finishes even if the phone that asked goes to sleep. Being refused is normal: someone else asked first.
  await keepGoing(restock(code, tokenOf(req))).catch(() => undefined);
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
