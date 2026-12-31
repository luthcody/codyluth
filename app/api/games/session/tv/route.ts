import { NextRequest, NextResponse } from 'next/server';
import { letIn, tooManyTvs } from '../../../../../lib/games/auth';
import { hasDatabase } from '../../../../../lib/games/cloudflare';
import { askForTv, checkTv } from '../../../../../lib/games/sessions';

const noStore = { headers: { 'Cache-Control': 'no-store' } };

/**
 * How a TV gets in without typing. Sent empty, it answers with an id for the TV's QR code and a
 * secret. The owner scans the code and says yes, and then sending both back signs the TV in.
 */
export async function POST(req: NextRequest) {
  if (!hasDatabase()) return NextResponse.json({ error: "TVs can't connect here." }, { status: 503 });
  const body = await req.json().catch(() => null);
  if (typeof body?.id === 'string' && typeof body?.secret === 'string') {
    const found = await checkTv(body.id, body.secret);
    if (found === 'gone') return NextResponse.json({ error: 'That code ran out. Get a new one.' }, { status: 404 });
    if (found === 'waiting') return NextResponse.json({ signedIn: false }, noStore);
    return letIn(req, NextResponse.json({ signedIn: true }, noStore), found.code);
  }
  if (await tooManyTvs(req)) return NextResponse.json({ error: 'Too many tries. Wait ten minutes and try again.' }, { status: 429 });
  return NextResponse.json(await askForTv(), noStore);
}
