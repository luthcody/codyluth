import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../lib/games/auth';
import { GameError, createRoom } from '../../../../lib/games/rooms';

export const runtime = 'edge';

export async function POST(req: NextRequest) {
  const denied = await requireFamily(req);
  if (denied) return denied;
  try {
    return NextResponse.json({ code: await createRoom() }, { status: 201 });
  } catch (error) {
    if (error instanceof GameError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
