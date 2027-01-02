import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../lib/games/auth';
import { cartoonsReady } from '../../../../lib/games/cartoons';
import { MAX_PEOPLE, MAX_PHOTO_BYTES, addPerson, cleanName, isJpeg, listPool } from '../../../../lib/games/people';

export async function GET(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  return NextResponse.json({ people: await listPool(group), cartoonsReady: cartoonsReady(), max: MAX_PEOPLE });
}

/**
 * The browser shrinks each photo and sends it as a JPEG body, with ?name= alongside.
 * With ?cartoon=done the picture is a cartoon already, so it's kept as it is.
 */
export async function POST(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;

  const tooBig = () => NextResponse.json({ error: 'That photo is too big.' }, { status: 413 });
  if (Number(req.headers.get('content-length')) > MAX_PHOTO_BYTES) return tooBig();
  const photo = await req.arrayBuffer();
  if (photo.byteLength > MAX_PHOTO_BYTES) return tooBig();
  if (!isJpeg(photo)) return NextResponse.json({ error: "That file isn't a photo we can use." }, { status: 400 });

  const query = req.nextUrl.searchParams;
  const person = await addPerson(group, cleanName(query.get('name')), photo, query.get('cartoon') === 'done');
  if (!person) return NextResponse.json({ error: `You can have up to ${MAX_PEOPLE} people.` }, { status: 409 });
  return NextResponse.json({ person }, { status: 201 });
}
