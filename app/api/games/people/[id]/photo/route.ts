import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../../../lib/games/auth';
import { readPhoto } from '../../../../../../lib/games/people';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const denied = requireFamily(req);
  if (denied) return denied;
  const photo = await readPhoto(params.id);
  if (!photo) return NextResponse.json({ error: 'Photo not found.' }, { status: 404 });
  return new NextResponse(new Uint8Array(photo), {
    headers: {
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=604800, immutable',
    },
  });
}
