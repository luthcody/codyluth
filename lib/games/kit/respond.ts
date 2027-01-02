import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../auth';
import { GameError } from './store';

/**
 * Runs a game request for a signed-in device, and turns a GameError into a message for the player.
 * `handler` gets the device's group. Pass the `code` of a game to refuse one of another group.
 */
export async function respond(req: NextRequest, handler: (group: string) => unknown, { status = 200, code }: { status?: number; code?: string } = {}) {
  const group = await requireGroup(req, code);
  if (typeof group !== 'string') return group;
  try {
    return NextResponse.json(await handler(group), { status, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof GameError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

/** The private token a device was given when it made or joined a game. */
export const tokenOf = (req: NextRequest) => req.headers.get('x-player');
