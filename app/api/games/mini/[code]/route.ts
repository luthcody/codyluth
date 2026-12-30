import { NextRequest } from 'next/server';
import { respond, tokenOf } from '../../../../../lib/games/kit/respond';
import { actMini, viewMini } from '../../../../../lib/games/mini';

type Context = { params: Promise<{ code: string }> };

/** ?id= is one mini game. The list of them comes along with the family game itself. */
export async function GET(req: NextRequest, { params }: Context) {
  const { code } = await params;
  return respond(req, async () => ({ mini: await viewMini(code, tokenOf(req), req.nextUrl.searchParams.get('id')) }));
}

export async function POST(req: NextRequest, { params }: Context) {
  const { code } = await params;
  return respond(req, async () => ({ mini: await actMini(code, tokenOf(req), await req.json().catch(() => null)) }));
}
