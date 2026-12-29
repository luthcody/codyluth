import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../../../lib/games/auth';
import { CartoonError, drawCartoon, keepPhoto } from '../../../../../../lib/games/cartoons';
import { keepGoing } from '../../../../../../lib/games/cloudflare';

export const runtime = 'edge';

type Context = { params: { id: string } };

/** Draws the cartoon, and answers when it's ready. That can take a minute. */
export async function POST(req: NextRequest, { params }: Context) {
  const denied = await requireFamily(req);
  if (denied) return denied;
  try {
    return NextResponse.json({ person: await keepGoing(drawCartoon(params.id)) });
  } catch (error) {
    if (!(error instanceof CartoonError)) throw error;
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
}

/** Goes back to the photo. */
export async function DELETE(req: NextRequest, { params }: Context) {
  const denied = await requireFamily(req);
  if (denied) return denied;
  const person = await keepPhoto(params.id);
  return person
    ? NextResponse.json({ person })
    : NextResponse.json({ error: 'That person was already removed.' }, { status: 404 });
}
