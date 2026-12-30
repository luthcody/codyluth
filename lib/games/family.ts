// How a device proves it has entered the family code. Kept free of Next.js, because the
// Worker itself (worker.ts) checks this too before it opens a live connection.

export const COOKIE = 'family_games';

const encode = (value: string) => new TextEncoder().encode(value);
export const normalize = (code: string) => code.trim().toLowerCase();

export async function sign(familyCode: string, message: string) {
  const key = await crypto.subtle.importKey('raw', encode(normalize(familyCode)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encode(message))));
}

/** What the cookie of a signed-in device holds. */
export const sessionValue = (familyCode: string) => sign(familyCode, 'family-games-session-v1');

/** Compares hashes in full, so timing doesn't reveal how much of a guess was right. */
export async function safeEqual(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map(async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', encode(value)))));
  return x.reduce((difference, byte, i) => difference | (byte ^ y[i]), 0) === 0;
}

export function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
