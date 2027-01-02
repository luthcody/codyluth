import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../../lib/games/auth';
import { readPhoto } from '../../../../../../lib/games/people';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  const found = await readPhoto(group, (await params).id);
  if (!found) return NextResponse.json({ error: 'Photo not found.' }, { status: 404 });
  return new NextResponse(found.photo, {
    headers: {
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      // A version's picture never changes. Asked for any other way, it could be replaced by a cartoon at any moment.
      'Cache-Control':
        req.nextUrl.searchParams.get('v') === String(found.version) ? 'private, max-age=604800, immutable' : 'private, no-cache',
    },
  });
}
