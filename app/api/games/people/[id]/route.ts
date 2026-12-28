import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../../lib/games/auth';
import { removePerson, updatePerson } from '../../../../../lib/games/people';

type Context = { params: { id: string } };
const notFound = () => NextResponse.json({ error: 'That person was already removed.' }, { status: 404 });

export async function PATCH(req: NextRequest, { params }: Context) {
  const denied = requireFamily(req);
  if (denied) return denied;
  const person = updatePerson(params.id, (await req.json().catch(() => null)) || {});
  return person ? NextResponse.json({ person }) : notFound();
}

export async function DELETE(req: NextRequest, { params }: Context) {
  const denied = requireFamily(req);
  if (denied) return denied;
  return removePerson(params.id) ? NextResponse.json({ removed: true }) : notFound();
}
