import { NextRequest, NextResponse } from 'next/server';
import { sectionsOf } from '../../../lib/accounts';

export const dynamic = 'force-dynamic';

/** Which sections of the settings this account may open. Each section's own API checks again. */
export async function GET(req: NextRequest) {
  const sections = await sectionsOf(req);
  return sections instanceof NextResponse ? sections : NextResponse.json({ sections }, { headers: { 'Cache-Control': 'no-store' } });
}
