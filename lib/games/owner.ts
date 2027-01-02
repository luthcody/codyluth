import { NextRequest, NextResponse } from 'next/server';
import { JWTVerifyGetKey, createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { hasDatabase, ownerSettings } from './cloudflare';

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

/**
 * Whether this request comes from the site's owner. Their browser gets a token from Clerk that
 * lasts a minute, and sends it along; here its signature, its age, the site it was made for and
 * whose it is are checked. It isn't a cookie, so another site can't make the browser send it.
 * Throws when Clerk's public keys can't be fetched, which says nothing about whose token it is.
 */
export async function isOwner(req: NextRequest) {
  const { publishableKey, userId } = ownerSettings();
  const issuer = clerkIssuer(publishableKey);
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '')?.[1];
  if (!issuer || !userId || !token) return false;
  try {
    const { payload } = await jwtVerify(token, keysOf(issuer), { issuer, subject: userId, algorithms: ['RS256'], clockTolerance: 5, requiredClaims: ['exp'] });
    return typeof payload.azp === 'string' && new URL(payload.azp).host === req.nextUrl.host && payload.sts !== 'pending';
  } catch (error) {
    if (error instanceof errors.JOSEError && !['ERR_JOSE_GENERIC', 'ERR_JWKS_TIMEOUT'].includes(error.code)) return false;
    throw error;
  }
}

export const problem = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Returns an error response unless this request comes from the owner. */
export async function requireOwner(req: NextRequest) {
  try {
    if (!(await isOwner(req))) return problem('Only the owner can do that.', 403);
  } catch (error) {
    console.error("Couldn't check who this is with Clerk", error);
    return problem("Couldn't check your sign-in just now. Try again in a moment.", 503);
  }
  return hasDatabase() ? null : problem('The games database is not connected here.', 503);
}
