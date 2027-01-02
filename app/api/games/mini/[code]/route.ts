import { NextRequest } from 'next/server';
import { respond, tokenOf } from '../../../../../lib/games/kit/respond';
import { actMini, viewMini } from '../../../../../lib/games/mini';
import { viewLounge } from '../../../../../lib/games/mini/lounge';
import { LOUNGE } from '../../../../../lib/games/mini/types';

type Context = { params: Promise<{ code: string }> };

/** ?id= is one mini game. The list of them comes along with the family game itself, or without ?id= for the games page. */
export async function GET(req: NextRequest, { params }: Context) {
  const { code } = await params;
  const id = req.nextUrl.searchParams.get('id');
  if (code.toUpperCase() === LOUNGE && !id) return respond(req, async (group) => ({ lounge: await viewLounge(group, tokenOf(req)) }));
  return respond(req, async (group) => ({ mini: await viewMini(group, code, tokenOf(req), id) }), { code });
}

export async function POST(req: NextRequest, { params }: Context) {
  const { code } = await params;
  return respond(req, async (group) => ({ mini: await actMini(group, code, tokenOf(req), await req.json().catch(() => null)) }), { code });
}
