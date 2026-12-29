import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../lib/games/auth';
import { GameError, createRoom, currentRoom } from '../../../../lib/games/rooms';

export const runtime = 'edge';

/** Which game a TV should show. The code is null when nobody is playing. */
export async function GET(req: NextRequest) {
  return (
    (await requireFamily(req)) ||
    NextResponse.json({ code: await currentRoom() }, { headers: { 'Cache-Control': 'no-store' } })
  );
}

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
