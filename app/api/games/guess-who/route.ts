import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../lib/games/auth';
import { GameError, createRoom, currentRoom } from '../../../../lib/games/rooms';

/** Which game a TV should show. The code is null when nobody is playing. */
export async function GET(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  return NextResponse.json({ code: await currentRoom(group) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  try {
    return NextResponse.json(await createRoom(group), { status: 201 });
  } catch (error) {
    if (error instanceof GameError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
