import { NextRequest, NextResponse } from 'next/server';
import { hasGame, requireGroup } from '../../../../../lib/games/auth';
import { addStrokes, cleanOps, readStrokes } from '../../../../../lib/games/sketch/strokes';

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The drawing so far: ?sheet=NAME&after=SEQ. A sheet's name can't be guessed, and only screens in the game are told it. */
export async function GET(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  const sheet = req.nextUrl.searchParams.get('sheet') || '';
  const after = Number(req.nextUrl.searchParams.get('after')) || 0;
  if (!/^[0-9a-f]{8,40}$/.test(sheet)) return refuse('No such drawing.', 400);
  return new NextResponse(await readStrokes(sheet, after), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/** The artist's phone adds to the drawing: { code, pen, seq, ms, ops }. */
export async function POST(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  const body = await req.json().catch(() => null);
  const data = cleanOps(body?.ops);
  const { code, pen, seq, ms } = body || {};
  if (!data || typeof code !== 'string' || typeof pen !== 'string' || !Number.isInteger(seq) || seq < 1) {
    return refuse("That drawing couldn't be read.", 400);
  }
  if (!(await hasGame(group, code.trim()))) return refuse("There's no game with that code.", 404);
  const length = Number.isFinite(ms) ? Math.max(0, Math.min(5000, Math.round(ms))) : 0;
  const added = await addStrokes(code.trim().toUpperCase().slice(0, 8), pen.slice(0, 64), seq, length, data);
  return added ? NextResponse.json({ ok: true }) : refuse('Pencils down: this turn is over.', 409);
}
