import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../lib/games/auth';
import { readStrokes, removeDrawing } from '../../../../../lib/games/drawings';

type Context = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: 'That drawing has been taken down.' }, { status: 404 });

/** One drawing's lines: {"strokes":[[ink,size,x,y,...],...]}. A drawing never changes, so screens keep it. */
export async function GET(req: NextRequest, { params }: Context) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  const strokes = await readStrokes(group, (await params).id);
  if (!strokes) return notFound();
  // Already JSON, so it goes out as the text it was saved as.
  return new NextResponse(`{"strokes":${strokes}}`, {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=604800, immutable' },
  });
}

/** Takes a drawing off the TV. Anyone in the group can. */
export async function DELETE(req: NextRequest, { params }: Context) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  return (await removeDrawing(group, (await params).id)) ? NextResponse.json({ removed: true }) : notFound();
}
