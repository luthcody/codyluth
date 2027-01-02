import { NextRequest } from 'next/server';
import { actGame, viewGame } from '../../../../../lib/games/kit/engine';
import { respond, tokenOf } from '../../../../../lib/games/kit/respond';

type Context = { params: Promise<{ code: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  const { code } = await params;
  return respond(req, async () => ({ room: await viewGame(code, tokenOf(req)) }), { code });
}

export async function POST(req: NextRequest, { params }: Context) {
  const { code } = await params;
  return respond(req, async () => actGame(code, tokenOf(req), await req.json().catch(() => null)), { code });
}
