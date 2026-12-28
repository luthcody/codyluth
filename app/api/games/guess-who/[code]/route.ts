import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../../../../../lib/games/auth';
import { GameError, act, joinRoom, viewRoom } from '../../../../../lib/games/rooms';

export const dynamic = 'force-dynamic';

type Context = { params: { code: string } };

async function respond(req: NextRequest, handler: () => unknown) {
  const denied = requireFamily(req);
  if (denied) return denied;
  try {
    return NextResponse.json(await handler(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof GameError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export async function GET(req: NextRequest, { params }: Context) {
  return respond(req, () => ({ room: viewRoom(params.code, req.headers.get('x-player')) }));
}

export async function POST(req: NextRequest, { params }: Context) {
  return respond(req, async () => {
    const action = await req.json().catch(() => null);
    let token = req.headers.get('x-player');
    if (action?.type === 'join') token = joinRoom(params.code, action.name, action.team);
    else act(params.code, token, action);
    return { room: viewRoom(params.code, token), token };
  });
}
