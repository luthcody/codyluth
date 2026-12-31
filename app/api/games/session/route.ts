import { NextRequest, NextResponse } from 'next/server';
import { signIn, signInStatus } from '../../../../lib/games/auth';

export async function GET(req: NextRequest) {
  return NextResponse.json(await signInStatus(req), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  return signIn(req, body?.code, body?.pass, body?.room);
}
