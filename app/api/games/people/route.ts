import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../lib/games/auth';
import { MAX_PEOPLE, MAX_PHOTO_BYTES, addPerson, cleanName, isJpeg, listPeople } from '../../../../lib/games/people';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return requireFamily(req) || NextResponse.json({ people: listPeople() });
}

/** The browser shrinks each photo and sends it as a JPEG body, with ?name= alongside. */
export async function POST(req: NextRequest) {
  const denied = requireFamily(req);
  if (denied) return denied;

  const tooBig = () => NextResponse.json({ error: 'That photo is too big.' }, { status: 413 });
  if (Number(req.headers.get('content-length')) > MAX_PHOTO_BYTES) return tooBig();
  const photo = Buffer.from(await req.arrayBuffer());
  if (photo.length > MAX_PHOTO_BYTES) return tooBig();
  if (!isJpeg(photo)) return NextResponse.json({ error: "That file isn't a photo we can use." }, { status: 400 });

  const person = addPerson(cleanName(req.nextUrl.searchParams.get('name')) || 'New person', photo);
  if (!person) return NextResponse.json({ error: `You can have up to ${MAX_PEOPLE} people.` }, { status: 409 });
  return NextResponse.json({ person }, { status: 201 });
}
