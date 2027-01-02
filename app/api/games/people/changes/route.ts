import { NextRequest, NextResponse } from 'next/server';
import { requireGroup } from '../../../../../lib/games/auth';
import { listChanges } from '../../../../../lib/games/cartoons';

/** Which pictures have changed lately, as [id, version, whether it's being drawn]. Every screen with faces asks this often. */
export async function GET(req: NextRequest) {
  const group = await requireGroup(req);
  if (typeof group !== 'string') return group;
  return NextResponse.json({ people: await listChanges(group) }, { headers: { 'Cache-Control': 'no-store' } });
}
