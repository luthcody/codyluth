// Turning the games on and off, and letting TVs in. Only the owner does either (app/api/games/owner).

import { db, familyCode, randomHex } from './cloudflare';
import { currentKey, safeEqual } from './family';
import { listRunning } from './kit/store';
import { ALL_GAMES, hangUp } from './live';
import { LOUNGE } from './mini/types';

export const TV_LINK_MS = 10 * 60 * 1000;

export type OwnerView = {
  on: boolean;
  since: number | null;
  /** What goes in the QR code. */
  pass: string | null;
  /** How many games are being played. */
  running: number;
  /** True until the games are turned on for the first time: people still get in with the old family code. */
  oldCode: boolean;
};

const latest = () =>
  db().prepare('SELECT code, opened_at FROM game_sessions ORDER BY id DESC LIMIT 1').first<{ code: string | null; opened_at: number }>();

export async function ownerView(): Promise<OwnerView> {
  const [session, running] = await Promise.all([latest(), listRunning()]);
  const on = !!session?.code;
  return { on, since: on ? session!.opened_at : null, pass: session?.code ?? null, running: running.length, oldCode: !session && !!familyCode() };
}

/** Unlocks the games with a new random code. Does nothing if they're already on. */
export async function turnOn() {
  const first = !(await latest());
  await db()
    .prepare('INSERT INTO game_sessions (code, opened_at) VALUES (?, ?) ON CONFLICT DO NOTHING')
    .bind(crypto.randomUUID().replace(/-/g, ''), Date.now())
    .run();
  if (first) await dropEveryone(); // whoever came in with the old family code
}

/** Locks the games: the code is wiped, so no phone, TV or QR code gets in any more. Everything saved stays. */
export async function turnOff() {
  await db().batch([
    db().prepare('UPDATE game_sessions SET code = NULL, closed_at = ? WHERE closed_at IS NULL').bind(Date.now()),
    db().prepare('DELETE FROM tv_links'),
  ]);
  await dropEveryone();
}

async function dropEveryone() {
  const { results } = await db().prepare("SELECT code FROM rooms WHERE phase != 'ended' ORDER BY active_at DESC LIMIT 200").all<{ code: string }>();
  await hangUp([ALL_GAMES, LOUNGE, ...results.map((room) => room.code)]);
}

/** A TV asks to be let in. It shows `id` in a QR code and keeps `secret` to itself. */
export async function askForTv() {
  const link = { id: randomHex(16), secret: randomHex(24) };
  const now = Date.now();
  await db().batch([
    db().prepare('DELETE FROM tv_links WHERE created_at < ?').bind(now - TV_LINK_MS),
    db().prepare('INSERT INTO tv_links (id, secret, created_at) VALUES (?, ?, ?)').bind(link.id, link.secret, now),
  ]);
  return link;
}

const findTv = (id: string) =>
  db()
    .prepare('SELECT secret, approved FROM tv_links WHERE id = ? AND created_at > ?')
    .bind(id, Date.now() - TV_LINK_MS)
    .first<{ secret: string; approved: number }>();

/** The owner says yes to a TV. False if it stopped waiting. */
export async function approveTv(id: string) {
  const { meta } = await db().prepare('UPDATE tv_links SET approved = 1 WHERE id = ? AND created_at > ?').bind(id, Date.now() - TV_LINK_MS).run();
  return meta.changes > 0;
}

/** The TV asks how it's going: 'gone' when it has to start again, or the code to let it in with. */
export async function checkTv(id: string, secret: string): Promise<'gone' | 'waiting' | { code: string }> {
  const link = await findTv(id);
  if (!link || !(await safeEqual(link.secret, secret))) return 'gone';
  const key = link.approved ? await currentKey(db(), '') : null;
  if (!key) return 'waiting';
  await db().prepare('DELETE FROM tv_links WHERE id = ?').bind(id).run();
  return { code: key.code };
}
