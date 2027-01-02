import { NextRequest, NextResponse } from 'next/server';
import { JWTVerifyGetKey, createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { hasDatabase, ownerSettings } from './games/cloudflare';
import { type Role, type SectionId, sectionsFor } from './sections';

/** A Clerk publishable key is just the address of the app's sign-in server, in base64 with a $ at the end. */
export function clerkIssuer(publishableKey: string) {
  try {
    const host = atob(publishableKey.replace(/^pk_(test|live)_/, ''));
    return /^[a-z0-9.-]+\$$/i.test(host) ? `https://${host.slice(0, -1)}` : null;
  } catch {
    return null;
  }
}

const keys = new Map<string, JWTVerifyGetKey>();
function keysOf(issuer: string) {
  let found = keys.get(issuer);
  if (!found) keys.set(issuer, (found = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))));
  return found;
}

/** What a Clerk account may do here, or null for one that isn't allowed in. */
const roleOf = (userId: string): Role | null => (userId === ownerSettings().userId ? 'owner' : null);

/**
 * The role of whoever sent this request. A logged-in browser gets a token from Clerk that lasts a
 * minute, and sends it along; here its signature, its age, the site it was made for and whose it is
 * are checked. It isn't a cookie, so another site can't make the browser send it.
 * Throws when Clerk's public keys can't be fetched, which says nothing about whose token it is.
 */
async function roleFrom(req: NextRequest): Promise<Role | null> {
  const issuer = clerkIssuer(ownerSettings().publishableKey);
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '')?.[1];
  if (!issuer || !token) return null;
  try {
    const { payload } = await jwtVerify(token, keysOf(issuer), { issuer, algorithms: ['RS256'], clockTolerance: 5, requiredClaims: ['exp', 'sub'] });
    const forHere = typeof payload.azp === 'string' && new URL(payload.azp).host === req.nextUrl.host && payload.sts !== 'pending';
    return forHere && payload.sub ? roleOf(payload.sub) : null;
  } catch (error) {
    if (error instanceof errors.JOSEError && !['ERR_JOSE_GENERIC', 'ERR_JWKS_TIMEOUT'].includes(error.code)) return null;
    throw error;
  }
}

export const problem = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The sections of the settings page that whoever sent this request may use, or an error response. */
export async function sectionsOf(req: NextRequest) {
  try {
    return sectionsFor(await roleFrom(req));
  } catch (error) {
    console.error("Couldn't check who this is with Clerk", error);
    return problem("Couldn't check your login just now. Try again in a moment.", 503);
  }
}

/** Returns an error response unless whoever sent this request may use this section of the settings. */
export async function requireSection(req: NextRequest, section: SectionId) {
  const sections = await sectionsOf(req);
  if (sections instanceof NextResponse) return sections;
  if (!sections.some(({ id }) => id === section)) return problem("Your account can't do that.", 403);
  return hasDatabase() ? null : problem('The games database is not connected here.', 503);
}
