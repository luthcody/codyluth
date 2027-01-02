import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../lib/games/auth';
import { LinkError, pictureFrom } from '../../../../../lib/games/links';

/** Fetches a picture from another site, which the browser isn't allowed to do, for it to shrink and add. */
export async function POST(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  const body = await req.json().catch(() => null);
  if (typeof body?.url !== 'string' || !body.url.trim() || body.url.length > 4000) {
    return NextResponse.json({ error: 'Paste a link first.' }, { status: 400 });
  }
  try {
    const { bytes, type } = await pictureFrom(body.url);
    return new NextResponse(bytes, {
      headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (!(error instanceof LinkError)) console.error('Fetching a link failed:', error);
    const message = error instanceof LinkError ? error.message : "Couldn't open that link. Add the photo as a file instead.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
