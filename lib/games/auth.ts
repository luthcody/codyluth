import { NextRequest, NextResponse } from 'next/server';
import { db, familyCode, hasDatabase } from './cloudflare';
import { COOKIE, Key, currentKey, normalize, safeEqual, sessionValue, sign } from './family';

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const COOKIE_SECONDS = 60 * 60 * 24 * 180;

const key = async () => (hasDatabase() ? currentKey(db(), familyCode()) : null);

// Only for the old family code, which must never be in a QR code itself.
const today = () => Math.floor(Date.now() / DAY_MS);
const oldPass = async (code: string, scope: string) => (await sign(code, `family-games-pass-v1:${scope}`)).slice(0, 16);

/** What goes in the QR codes: the session's own random code. Null while the games are off. */
export async function makePass(room: string | null) {
  const now = await key();
  if (!now?.typed) return now?.code ?? null;
  return oldPass(now.code, room ? `room:${room.toUpperCase()}` : `day:${today()}`);
}

async function passIsGood({ code, typed }: Key, pass: string, room: string | null) {
  if (!typed) return safeEqual(pass, code);
  if (room) {
    const open = await db().prepare("SELECT 1 AS open FROM rooms WHERE code = ? AND phase != 'ended'").bind(room.toUpperCase()).first();
    return !!open && safeEqual(pass, await oldPass(code, `room:${room.toUpperCase()}`));
  }
  const days = await Promise.all([today(), today() - 1].map((day) => oldPass(code, `day:${day}`)));
  return (await Promise.all(days.map((good) => safeEqual(pass, good)))).some(Boolean);
}

/** Whether this device is in, and whether the old family code can still be typed. */
export async function signInStatus(req: NextRequest) {
  const now = await key();
  const cookie = req.cookies.get(COOKIE)?.value;
  return { signedIn: !!now && !!cookie && (await safeEqual(cookie, await sessionValue(now.code))), typed: !!now?.typed };
}

/** Returns an error response unless the games are on and this device was let in. */
export async function requireFamily(req: NextRequest) {
  return (await signInStatus(req)).signedIn ? null : NextResponse.json({ error: 'The games are locked.' }, { status: 401 });
}

/** Lets the device that gets this response in, for as long as this session is on. */
export async function letIn(req: NextRequest, response: NextResponse, code: string) {
  response.cookies.set(COOKIE, await sessionValue(code), {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.nextUrl.protocol === 'https:',
    path: '/',
    maxAge: COOKIE_SECONDS,
  });
  return response;
}

const addressOf = (req: NextRequest) => req.headers.get('cf-connecting-ip') || 'local';

/** Counts a try before it's checked, so sending many at once can't beat the limit. */
export async function tooMany(name: string, most: number) {
  const now = Date.now();
  const [, counted] = await db().batch([
    db().prepare('DELETE FROM sign_in_attempts WHERE reset_at < ?').bind(now),
    db()
      .prepare(
        `INSERT INTO sign_in_attempts (address, count, reset_at) VALUES (?, 1, ?)
         ON CONFLICT (address) DO UPDATE SET count = count + 1 RETURNING count`
      )
      .bind(name, now + WINDOW_MS),
  ]);
  return counted.results[0].count > most;
}

/** Signs a device in with the code from a QR code, or with the old family code while that still counts. */
export async function signIn(req: NextRequest, attempt: unknown, pass?: unknown, room?: unknown) {
  const now = await key();
  if (!now) return NextResponse.json({ error: 'The games are locked.' }, { status: 401 });

  const address = addressOf(req);
  if (await tooMany(address, MAX_ATTEMPTS)) {
    return NextResponse.json({ error: 'Too many tries. Wait ten minutes and try again.' }, { status: 429 });
  }

  if (typeof pass === 'string') {
    if (!(await passIsGood(now, pass, typeof room === 'string' && room ? room : null))) {
      return NextResponse.json({ error: 'That invite is too old. Ask for a new one.' }, { status: 401 });
    }
  } else if (!now.typed || typeof attempt !== 'string' || !(await safeEqual(normalize(attempt), normalize(now.code)))) {
    return NextResponse.json({ error: now.typed ? "That's not the family code." : 'Scan the QR code on the TV, or open an invite link.' }, { status: 401 });
  }

  await db().prepare('DELETE FROM sign_in_attempts WHERE address = ?').bind(address).run();
  return letIn(req, NextResponse.json({ signedIn: true }), now.code);
}

/** Limits how many TVs one address can ask to connect. */
export const tooManyTvs = (req: NextRequest) => tooMany(`tv:${addressOf(req)}`, 20);
