import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../lib/games/auth';
import { GameError, act, joinRoom, viewRoom } from '../../../../../lib/games/rooms';

type Context = { params: Promise<{ code: string }> };

async function respond(req: NextRequest, code: string, handler: () => unknown) {
  const group = await requireGroup(req, code);
  if (typeof group !== 'string') return group;
  try {
    return NextResponse.json(await handler(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof GameError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export async function GET(req: NextRequest, { params }: Context) {
  const { code } = await params;
  return respond(req, code, async () => ({ room: await viewRoom(code, req.headers.get('x-player')) }));
}

export async function POST(req: NextRequest, { params }: Context) {
  const { code } = await params;
  return respond(req, code, async () => {
    const action = await req.json().catch(() => null);
    if (action?.type === 'join') return joinRoom(code, req.headers.get('x-player'), action.name, action.team, action.personId);
    return act(code, req.headers.get('x-player'), action);
  });
}
