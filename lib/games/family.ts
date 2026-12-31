// How a device proves it was let in. Kept free of Next.js, because the Worker itself (worker.ts)
// checks this too before it opens a live connection.

export const COOKIE = 'family_games';

/** What a live connection is closed with when the games are turned off. */
export const LOCKED = 4401;

/** The code that lets devices in right now. `typed` is true for the old family code, which people type. */
export type Key = { code: string; typed: boolean };
type Reader = { prepare(sql: string): { first<T>(): Promise<T | null> } };

/**
 * Null while the games are off. The old family code (a secret on the Worker) only counts until
 * the games are turned on for the first time, so nobody is locked out before then. After that
 * the only way in is the code of the session that's on.
 */
export async function currentKey(database: Reader, familyCode: string): Promise<Key | null> {
  const latest = await database.prepare('SELECT code FROM game_sessions ORDER BY id DESC LIMIT 1').first<{ code: string | null }>();
  if (latest) return latest.code ? { code: latest.code, typed: false } : null;
  return familyCode.trim() ? { code: familyCode.trim(), typed: true } : null;
}

const encode = (value: string) => new TextEncoder().encode(value);
export const normalize = (code: string) => code.trim().toLowerCase();

export async function sign(code: string, message: string) {
  const key = await crypto.subtle.importKey('raw', encode(normalize(code)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encode(message))));
}

/** What the cookie of a signed-in device holds. */
export const sessionValue = (code: string) => sign(code, 'family-games-session-v1');

/** Compares hashes in full, so timing doesn't reveal how much of a guess was right. */
export async function safeEqual(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map(async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', encode(value)))));
  return x.reduce((difference, byte, i) => difference | (byte ^ y[i]), 0) === 0;
}

export function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
