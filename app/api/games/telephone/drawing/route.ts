import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../../lib/games/auth';
import { cleanDrawing, readDrawing, saveDrawing } from '../../../../../lib/games/telephone/drawings';

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** A finished drawing: ?sheet=NAME. Any signed-in family device that has been told its name may look. */
export async function GET(req: NextRequest) {
  const denied = await requireFamily(req);
  if (denied) return denied;
  const sheet = req.nextUrl.searchParams.get('sheet') || '';
  if (!/^[0-9a-f]{8,40}$/.test(sheet)) return refuse('No such drawing.', 400);
  const drawing = await readDrawing(sheet);
  if (!drawing) return refuse('No such drawing.', 404);
  // A drawing never changes once its step is over, so screens may keep it.
  return new NextResponse(drawing, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=3600' } });
}

/** The artist's phone saves its drawing: { code, pen, ops }. */
export async function POST(req: NextRequest) {
  const denied = await requireFamily(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const data = cleanDrawing(body?.ops);
  const { code, pen } = body || {};
  if (!data || typeof code !== 'string' || typeof pen !== 'string' || !/^p[0-9a-f]{8,40}$/.test(pen)) {
    return refuse("That drawing couldn't be read.", 400);
  }
  const saved = await saveDrawing(code.trim().toUpperCase().slice(0, 8), pen, data);
  return saved ? NextResponse.json({ ok: true }) : refuse('Pencils down: this step is over.', 409);
}
