// Turning each group's games on and off, and letting TVs in. Only the owner does either (app/api/games/owner).

import { db, familyCode, randomHex } from './cloudflare';
import { FAMILY, openKeys, safeEqual, withinGroup } from './family';
import { Group, listGroups } from './groups';
import { listRunning } from './kit/store';
import { ALL_GAMES, hangUp } from './live';
import { LOUNGE } from './mini/types';

export const TV_LINK_MS = 10 * 60 * 1000;

/** How things stand in one group. */
export type GroupView = Group & {
  on: boolean;
  since: number | null;
  /** What goes in the QR code. */
  pass: string | null;
  /** How many games are being played. */
  running: number;
  /** How many people are in its photos. */
  people: number;
};

export type OwnerView = {
  groups: GroupView[];
  /** True until any games are turned on for the first time: people still get in with the old family code. */
  oldCode: boolean;
};

const neverOn = async () => !(await db().prepare('SELECT 1 AS found FROM game_sessions LIMIT 1').first());

export async function ownerView(): Promise<OwnerView> {
  const [groups, { results: open }, { results: counts }, first] = await Promise.all([
    listGroups(),
    db().prepare('SELECT group_id, code, opened_at FROM game_sessions WHERE code IS NOT NULL').all<{ group_id: string; code: string; opened_at: number }>(),
    db().prepare('SELECT group_id, COUNT(*) AS count FROM people GROUP BY group_id').all<{ group_id: string; count: number }>(),
    neverOn(),
  ]);
  return {
    groups: await Promise.all(
      groups.map(async (group) => {
        const session = open.find((row) => row.group_id === group.id);
        return {
          ...group,
          on: !!session,
          since: session?.opened_at ?? null,
          pass: session?.code ?? null,
          running: (await listRunning(group.id)).length,
          people: counts.find((row) => row.group_id === group.id)?.count ?? 0,
        };
      })
    ),
    oldCode: first && !!familyCode(),
  };
}

/** Unlocks a group's games with a new random code. Does nothing if they're already on. */
export async function turnOn(group: string) {
  const first = await neverOn();
  await db()
    .prepare('INSERT INTO game_sessions (code, opened_at, group_id) SELECT ?, ?, id FROM game_groups WHERE id = ? ON CONFLICT DO NOTHING')
    .bind(crypto.randomUUID().replace(/-/g, ''), Date.now(), group)
    .run();
  if (first) await dropEveryone(FAMILY); // whoever came in with the old family code
}

/** Locks a group's games: the code is wiped, so no phone, TV or QR code gets in any more. Everything saved stays. */
export async function turnOff(group: string) {
  await db().batch([
    db().prepare('UPDATE game_sessions SET code = NULL, closed_at = ? WHERE closed_at IS NULL AND group_id = ?').bind(Date.now(), group),
    db().prepare('DELETE FROM tv_links WHERE group_id = ?').bind(group),
  ]);
  await dropEveryone(group);
}

async function dropEveryone(group: string) {
  const { results } = await db()
    .prepare("SELECT code FROM rooms WHERE phase != 'ended' AND group_id = ? ORDER BY active_at DESC LIMIT 200")
    .bind(group)
    .all<{ code: string }>();
  await hangUp([withinGroup(ALL_GAMES, group), withinGroup(LOUNGE, group), ...results.map((room) => room.code)]);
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
    .prepare('SELECT secret, approved, group_id FROM tv_links WHERE id = ? AND created_at > ?')
    .bind(id, Date.now() - TV_LINK_MS)
    .first<{ secret: string; approved: number; group_id: string | null }>();

/** The owner says yes to a TV, and to which group it shows. False if it stopped waiting. */
export async function approveTv(id: string, group: string) {
  const { meta } = await db().prepare('UPDATE tv_links SET approved = 1, group_id = ? WHERE id = ? AND created_at > ?').bind(group, id, Date.now() - TV_LINK_MS).run();
  return meta.changes > 0;
}

/** The TV asks how it's going: 'gone' when it has to start again, or the code to let it in with. */
export async function checkTv(id: string, secret: string): Promise<'gone' | 'waiting' | { code: string }> {
  const link = await findTv(id);
  if (!link || !(await safeEqual(link.secret, secret))) return 'gone';
  const key = link.approved ? (await openKeys(db(), '')).find(({ group }) => group.id === link.group_id) : null;
  if (!key) return 'waiting';
  await db().prepare('DELETE FROM tv_links WHERE id = ?').bind(id).run();
  return { code: key.code };
}
