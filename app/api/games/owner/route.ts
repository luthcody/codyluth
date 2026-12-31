import { NextRequest, NextResponse } from 'next/server';
import { letIn } from '../../../../lib/games/auth';
import { hasDatabase } from '../../../../lib/games/cloudflare';
import { isOwner } from '../../../../lib/games/owner';
import { approveTv, ownerView, turnOff, turnOn } from '../../../../lib/games/sessions';

const problem = (error: string, status: number) => NextResponse.json({ error }, { status });

async function refuse(req: NextRequest) {
  try {
    if (!(await isOwner(req))) return problem('Only the owner can do that.', 403);
  } catch (error) {
    console.error("Couldn't check who this is with Clerk", error);
    return problem("Couldn't check your sign-in just now. Try again in a moment.", 503);
  }
  return hasDatabase() ? null : problem('The games database is not connected here.', 503);
}

/** How things stand. The owner's own device is let in too whenever the games are on. */
async function answer(req: NextRequest) {
  const view = await ownerView();
  const response = NextResponse.json(view, { headers: { 'Cache-Control': 'no-store' } });
  return view.pass ? letIn(req, response, view.pass) : response;
}

export async function GET(req: NextRequest) {
  return (await refuse(req)) || answer(req);
}

/** {type: 'on'} and {type: 'off'} unlock and lock the games. {type: 'tv', id} lets a TV in. */
export async function POST(req: NextRequest) {
  const refused = await refuse(req);
  if (refused) return refused;
  const body = await req.json().catch(() => null);
  if (body?.type === 'on') await turnOn();
  else if (body?.type === 'off') await turnOff();
  else if (body?.type === 'tv' && typeof body.id === 'string') {
    if (!(await ownerView()).on) return problem('Turn the games on first.', 409);
    if (!(await approveTv(body.id))) return problem('That TV stopped waiting. Get a new code on it and scan that.', 404);
  } else return problem('Unknown request.', 400);
  return answer(req);
}
