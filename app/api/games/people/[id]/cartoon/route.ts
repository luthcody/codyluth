import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../../lib/games/auth';
import { CartoonError, drawCartoon, keepPhoto } from '../../../../../../lib/games/cartoons';
import { keepGoing } from '../../../../../../lib/games/cloudflare';

type Context = { params: Promise<{ id: string }> };

/** Draws the cartoon, and answers when it's ready. That can take a minute. */
export async function POST(req: NextRequest, { params }: Context) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  try {
    return NextResponse.json({ person: await keepGoing(drawCartoon(group, (await params).id)) });
  } catch (error) {
    if (!(error instanceof CartoonError)) throw error;
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
}

/** Goes back to the photo. */
export async function DELETE(req: NextRequest, { params }: Context) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  const person = await keepPhoto(group, (await params).id);
  return person
    ? NextResponse.json({ person })
    : NextResponse.json({ error: 'That person was already removed.' }, { status: 404 });
}
