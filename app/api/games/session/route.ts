import { NextRequest, NextResponse } from 'next/server';
import { isSignedIn, signIn } from '../../../../lib/games/auth';
import { isConfigured } from '../../../../lib/games/cloudflare';

export const runtime = 'edge';

export async function GET(req: NextRequest) {
  return NextResponse.json({ configured: isConfigured(), signedIn: await isSignedIn(req) });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  return signIn(req, body?.code, body?.pass, body?.room);
}
