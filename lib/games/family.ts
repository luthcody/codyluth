// How a device proves it was let in. Kept free of Next.js, because the Worker itself (worker.ts)
// checks this too before it opens a live connection.

export const COOKIE = 'family_games';

/** What a live connection is closed with when the games are turned off. */
export const LOCKED = 4401;

/** The first group, which has everything from before there were groups. */
export const FAMILY = 'family';

/** A code that lets devices in to one group right now. `typed` is true for the old family code, which people type. */
export type Key = { code: string; typed: boolean; group: { id: string; name: string } };
type Statement = { bind(...values: unknown[]): Statement; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> };
/** The little of the database API that this needs, which the site and the Worker each have their own type for. */
export type Reader = { prepare(sql: string): Statement };

/**
 * The codes of every group whose games are on. The old family code (a secret on the Worker) only
 * counts until any games are turned on for the first time, so nobody is locked out before then.
 * After that the only way in is the code of a session that's on.
 */
export async function openKeys(database: Reader, familyCode: string): Promise<Key[]> {
  const { results } = await database
    .prepare('SELECT s.code, g.id, g.name FROM game_sessions s JOIN game_groups g ON g.id = s.group_id WHERE s.code IS NOT NULL')
    .all<{ code: string; id: string; name: string }>();
  if (results.length || !familyCode.trim()) return results.map(({ code, ...group }) => ({ code, typed: false, group }));
  if (await database.prepare('SELECT 1 AS found FROM game_sessions LIMIT 1').first()) return [];
  return [{ code: familyCode.trim(), typed: true, group: { id: FAMILY, name: 'Family' } }];
}

/** The key that this device's cookie was made with, which says what group it's in. Null when it has to scan again. */
export async function keyFor(keys: Key[], cookie: string | undefined) {
  if (!cookie) return null;
  for (const key of keys) if (await safeEqual(cookie, await sessionValue(key.code))) return key;
  return null;
}

/** Every group has its own list of running games and its own mini games page, so their live news is kept apart by name. */
export const withinGroup = (name: string, group: string) => `${name}:${group}`;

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
