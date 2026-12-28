import { NextRequest, NextResponse } from 'next/server';
import { db, familyCode, isConfigured, toHex } from './cloudflare';

const COOKIE = 'family_games';
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 10 * 60 * 1000;

const encode = (value: string) => new TextEncoder().encode(value);
const normalize = (code: string) => code.trim().toLowerCase();

async function sessionValue() {
  const key = await crypto.subtle.importKey(
    'raw',
    encode(normalize(familyCode())),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encode('family-games-session-v1'))));
}

/** Compares hashes in full, so timing doesn't reveal how much of a guess was right. */
async function safeEqual(a: string, b: string) {
  const [x, y] = await Promise.all(
    [a, b].map(async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', encode(value))))
  );
  return x.reduce((difference, byte, i) => difference | (byte ^ y[i]), 0) === 0;
}

export async function isSignedIn(req: NextRequest) {
  const cookie = req.cookies.get(COOKIE)?.value;
  return isConfigured() && !!cookie && safeEqual(cookie, await sessionValue());
}

/** Returns an error response unless this device has entered the family code. */
export async function requireFamily(req: NextRequest) {
  return (await isSignedIn(req)) ? null : NextResponse.json({ error: 'Enter the family code first.' }, { status: 401 });
}

export async function signIn(req: NextRequest, attempt: unknown) {
  if (!isConfigured()) {
    return NextResponse.json({ error: 'The family code has not been set up yet.' }, { status: 503 });
  }

  // Count the attempt before checking it, so sending many at once can't beat the limit.
  const address = req.headers.get('cf-connecting-ip') || 'local';
  const now = Date.now();
  const [, counted] = await db().batch([
    db().prepare('DELETE FROM sign_in_attempts WHERE reset_at < ?').bind(now),
    db()
      .prepare(
        `INSERT INTO sign_in_attempts (address, count, reset_at) VALUES (?, 1, ?)
         ON CONFLICT (address) DO UPDATE SET count = count + 1 RETURNING count`
      )
      .bind(address, now + WINDOW_MS),
  ]);
  if (counted.results[0].count > MAX_ATTEMPTS) {
    return NextResponse.json({ error: 'Too many tries. Wait ten minutes and try again.' }, { status: 429 });
  }

  if (typeof attempt !== 'string' || !(await safeEqual(normalize(attempt), normalize(familyCode())))) {
    return NextResponse.json({ error: "That's not the family code." }, { status: 401 });
  }

  await db().prepare('DELETE FROM sign_in_attempts WHERE address = ?').bind(address).run();
  const response = NextResponse.json({ signedIn: true });
  response.cookies.set(COOKIE, await sessionValue(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.nextUrl.protocol === 'https:',
    path: '/',
    maxAge: 60 * 60 * 24 * 180,
  });
  return response;
}
