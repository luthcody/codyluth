import { NextRequest } from 'next/server';
import { createGame, listRunning } from '../../../../lib/games/kit/engine';
import { kindOf } from '../../../../lib/games/kit/store';
import { respond } from '../../../../lib/games/kit/respond';
import { createRoom as createGuessWho } from '../../../../lib/games/rooms';
import { kinds } from '../../../../lib/games/registry';

/** The games in play right now (four at most), and the kinds of game there are. With ?room=CODE, which kind that game is. */
export async function GET(req: NextRequest) {
  const room = req.nextUrl.searchParams.get('room');
  return respond(req, async (group) => (room ? { kind: await kindOf(group, room) } : { games: await listRunning(group), kinds: kinds() }));
}

/** Starts a game of the given kind. Whoever does is its game master, and gets a token to prove it. */
export async function POST(req: NextRequest) {
  return respond(
    req,
    async (group) => {
      const kind = (await req.json().catch(() => null))?.kind;
      return kind === 'guess-who' ? createGuessWho(group) : createGame(group, String(kind));
    },
    { status: 201 },
  );
}
