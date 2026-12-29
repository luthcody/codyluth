import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../../lib/games/auth';
import { addStrokes, cleanOps, readStrokes } from '../../../../../lib/games/sketch/strokes';

export const runtime = 'edge';

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The drawing so far: ?sheet=NAME&after=SEQ. Any signed-in family device may watch. */
export async function GET(req: NextRequest) {
  const denied = await requireFamily(req);
  if (denied) return denied;
  const sheet = req.nextUrl.searchParams.get('sheet') || '';
  const after = Number(req.nextUrl.searchParams.get('after')) || 0;
  if (!/^[0-9a-f]{8,40}$/.test(sheet)) return refuse('No such drawing.', 400);
  return new NextResponse(await readStrokes(sheet, after), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/** The artist's phone adds to the drawing: { code, pen, seq, ms, ops }. */
export async function POST(req: NextRequest) {
  const denied = await requireFamily(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const data = cleanOps(body?.ops);
  const { code, pen, seq, ms } = body || {};
  if (!data || typeof code !== 'string' || typeof pen !== 'string' || !Number.isInteger(seq) || seq < 1) {
    return refuse("That drawing couldn't be read.", 400);
  }
  const length = Number.isFinite(ms) ? Math.max(0, Math.min(5000, Math.round(ms))) : 0;
  const added = await addStrokes(code.trim().toUpperCase().slice(0, 8), pen.slice(0, 64), seq, length, data);
  return added ? NextResponse.json({ ok: true }) : refuse('Pencils down: this turn is over.', 409);
}
