import { NextRequest, NextResponse } from 'next/server';
import { db, familyCode, hasDatabase } from './cloudflare';
import { COOKIE, Key, keyFor, normalize, openKeys, safeEqual, sessionValue, sign } from './family';
import { LOUNGE } from './mini/types';

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const COOKIE_SECONDS = 60 * 60 * 24 * 180;

const keys = async (): Promise<Key[]> => (hasDatabase() ? openKeys(db(), familyCode()) : []);

// Only for the old family code, which must never be in a QR code itself.
const today = () => Math.floor(Date.now() / DAY_MS);
const oldPass = async (code: string, scope: string) => (await sign(code, `family-games-pass-v1:${scope}`)).slice(0, 16);

/** What goes in a group's QR codes: its session's own random code. Null while its games are off. */
export async function makePass(group: string, room: string | null) {
  const now = (await keys()).find((key) => key.group.id === group);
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

/** Whether this device is in, which group it's in, and whether the old family code can still be typed. */
export async function signInStatus(req: NextRequest) {
  const open = await keys();
  const mine = await keyFor(open, req.cookies.get(COOKIE)?.value);
  return { signedIn: !!mine, group: mine?.group ?? null, typed: open.some((key) => key.typed) };
}

/**
 * The id of the group this device was let in to, or an error response to send back. Everything
 * a device asks for must be looked up within that group. With `code`, also refuses a game that
 * isn't that group's, exactly as if it didn't exist.
 */
export async function requireGroup(req: NextRequest, code?: string): Promise<string | NextResponse> {
  const { group } = await signInStatus(req);
  if (!group) return NextResponse.json({ error: 'The games are locked.' }, { status: 401 });
  if (code !== undefined && code.toUpperCase() !== LOUNGE && !(await hasGame(group.id, code))) return noGame();
  return group.id;
}

export const noGame = () => NextResponse.json({ error: "There's no game with that code." }, { status: 404 });

export async function hasGame(group: string, code: string) {
  return !!(await db().prepare('SELECT 1 AS found FROM rooms WHERE code = ? AND group_id = ?').bind(code.toUpperCase(), group).first());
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
  const open = await keys();
  if (!open.length) return NextResponse.json({ error: 'The games are locked.' }, { status: 401 });

  const address = addressOf(req);
  if (await tooMany(address, MAX_ATTEMPTS)) {
    return NextResponse.json({ error: 'Too many tries. Wait ten minutes and try again.' }, { status: 429 });
  }

  let now: Key | undefined;
  if (typeof pass === 'string') {
    for (const key of open) {
      if (await passIsGood(key, pass, typeof room === 'string' && room ? room : null)) now = key;
    }
    if (!now) {
      return NextResponse.json({ error: 'That invite is too old. Ask for a new one.' }, { status: 401 });
    }
  } else {
    const typed = open.find((key) => key.typed);
    if (typed && typeof attempt === 'string' && (await safeEqual(normalize(attempt), normalize(typed.code)))) now = typed;
    else return NextResponse.json({ error: typed ? "That's not the family code." : 'Scan the QR code on the TV, or open an invite link.' }, { status: 401 });
  }

  await db().prepare('DELETE FROM sign_in_attempts WHERE address = ?').bind(address).run();
  return letIn(req, NextResponse.json({ signedIn: true }), now.code);
}

/** Limits how many TVs one address can ask to connect. */
export const tooManyTvs = (req: NextRequest) => tooMany(`tv:${addressOf(req)}`, 20);
