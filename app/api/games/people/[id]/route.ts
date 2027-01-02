import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../lib/games/auth';
import { removePerson, updatePerson } from '../../../../../lib/games/people';

type Context = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: 'That person was already removed.' }, { status: 404 });

export async function PATCH(req: NextRequest, { params }: Context) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  const person = await updatePerson(group, (await params).id, (await req.json().catch(() => null)) || {});
  return person ? NextResponse.json({ person }) : notFound();
}

export async function DELETE(req: NextRequest, { params }: Context) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  return (await removePerson(group, (await params).id)) ? NextResponse.json({ removed: true }) : notFound();
}
