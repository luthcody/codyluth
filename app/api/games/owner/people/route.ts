import { NextRequest, NextResponse } from 'next/server';
import { problem, requireSection } from '../../../../../lib/accounts';
import { listEveryone, readAnyPhoto } from '../../../../../lib/games/people';

/** Everyone in every group, so the owner can put someone in another one. With ?photo=ID, that person's picture. */
export async function GET(req: NextRequest) {
  const refused = await requireSection(req, 'games');
  if (refused) return refused;
  const id = req.nextUrl.searchParams.get('photo');
  if (!id) return NextResponse.json({ people: await listEveryone() }, { headers: { 'Cache-Control': 'no-store' } });
  const found = await readAnyPhoto(id);
  if (!found) return problem('Photo not found.', 404);
  return new NextResponse(found.photo, { headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' } });
}
