import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

const COOKIE = 'family_games';
const MAX_FAILURES = 10;
const WINDOW_MS = 10 * 60 * 1000;

const globals = globalThis as unknown as { familyCodeFailures?: Map<string, { count: number; resetAt: number }> };
const failures = (globals.familyCodeFailures ??= new Map());

const familyCode = () => (process.env.GAMES_FAMILY_CODE || '').trim();
const normalize = (code: string) => code.trim().toLowerCase();

export const isConfigured = () => familyCode() !== '';

function sessionValue() {
  return crypto.createHmac('sha256', normalize(familyCode())).update('family-games-session-v1').digest('hex');
}

function safeEqual(a: string, b: string) {
  const digest = (value: string) => crypto.createHash('sha256').update(value).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}

export function isSignedIn(req: NextRequest) {
  const cookie = req.cookies.get(COOKIE)?.value;
  return isConfigured() && !!cookie && safeEqual(cookie, sessionValue());
}

/** Returns an error response unless this device has entered the family code. */
export function requireFamily(req: NextRequest) {
  return isSignedIn(req) ? null : NextResponse.json({ error: 'Enter the family code first.' }, { status: 401 });
}

function clientKey(req: NextRequest) {
  // Azure's front end appends the real address last; earlier entries can be forged.
  const last = (req.headers.get('x-forwarded-for') || '').split(',').pop()!.trim();
  return last.replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1').replace(/^\[(.*)\]:\d+$/, '$1') || 'local';
}

export function signIn(req: NextRequest, attempt: unknown) {
  if (!isConfigured()) {
    return NextResponse.json({ error: 'The family code has not been set up yet.' }, { status: 503 });
  }

  const now = Date.now();
  failures.forEach((entry, key) => {
    if (entry.resetAt < now) failures.delete(key);
  });

  const key = clientKey(req);
  const entry = failures.get(key) || { count: 0, resetAt: now + WINDOW_MS };
  if (entry.count >= MAX_FAILURES) {
    return NextResponse.json({ error: 'Too many tries. Wait ten minutes and try again.' }, { status: 429 });
  }

  if (typeof attempt !== 'string' || !safeEqual(normalize(attempt), normalize(familyCode()))) {
    entry.count += 1;
    failures.set(key, entry);
    return NextResponse.json({ error: "That's not the family code." }, { status: 401 });
  }

  failures.delete(key);
  const response = NextResponse.json({ signedIn: true });
  response.cookies.set(COOKIE, sessionValue(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: (req.headers.get('x-forwarded-proto') || '').startsWith('https'),
    path: '/',
    maxAge: 60 * 60 * 24 * 180,
  });
  return response;
}
