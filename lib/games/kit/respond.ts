import { NextRequest, NextResponse } from 'next/server';
import { requireFamily } from '../auth';
import { GameError } from './store';

/** Runs a game request for a signed-in device, and turns a GameError into a message for the player. */
export async function respond(req: NextRequest, handler: () => unknown, status = 200) {
  const denied = await requireFamily(req);
  if (denied) return denied;
  try {
    return NextResponse.json(await handler(), { status, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof GameError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

/** The private token a device was given when it made or joined a game. */
export const tokenOf = (req: NextRequest) => req.headers.get('x-player');
