import { NextRequest, NextResponse } from 'next/server';
import { isConfigured, isSignedIn, signIn } from '../../../../lib/games/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return NextResponse.json({ configured: isConfigured(), signedIn: isSignedIn(req) });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  return signIn(req, body?.code);
}
