import { NextRequest } from 'next/server';
import { actGame, viewGame } from '../../../../../lib/games/kit/engine';
import { respond, tokenOf } from '../../../../../lib/games/kit/respond';

export const runtime = 'edge';

type Context = { params: { code: string } };

export async function GET(req: NextRequest, { params }: Context) {
  return respond(req, async () => ({ room: await viewGame(params.code, tokenOf(req)) }));
}

export async function POST(req: NextRequest, { params }: Context) {
  return respond(req, async () => actGame(params.code, tokenOf(req), await req.json().catch(() => null)));
}
