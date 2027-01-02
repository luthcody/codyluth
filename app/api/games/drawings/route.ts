import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../lib/games/auth';
import { addDrawing, cleanStrokes, listDrawings } from '../../../../lib/games/drawings';

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The drawings on the TV, newest first, without their lines. */
export async function GET(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  return NextResponse.json({ drawings: await listDrawings(group) }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Sends a drawing to the TV: { personId } or { name } for a guest, { title }, { strokes }. */
export async function POST(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  const body = await req.json().catch(() => null);
  const strokes = cleanStrokes(body?.strokes);
  if (!strokes) return refuse("That drawing couldn't be read. Is it empty, or enormous?", 400);
  const drawing = await addDrawing(group, { personId: body.personId, name: body.name }, body.title, strokes);
  return drawing ? NextResponse.json({ drawing }, { status: 201 }) : refuse('Say who drew it first.', 400);
}
