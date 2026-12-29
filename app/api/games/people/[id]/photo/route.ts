import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../../../lib/games/auth';
import { readPhoto } from '../../../../../../lib/games/people';

export const runtime = 'edge';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireFamily(req);
  if (denied) return denied;
  const photo = await readPhoto(params.id);
  if (!photo) return NextResponse.json({ error: 'Photo not found.' }, { status: 404 });
  return new NextResponse(photo, {
    headers: {
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      // Without a version, the picture could be replaced by a cartoon at any time.
      'Cache-Control': req.nextUrl.searchParams.has('v') ? 'private, max-age=604800, immutable' : 'private, max-age=60',
    },
  });
}
