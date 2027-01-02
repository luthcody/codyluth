// What every kind of game shares in the database: rooms, who is around, which games
// are running, and which device holds which players. Guess Who uses this too.

import { db, randomHex } from '../cloudflare';
import { tell, tellGames } from '../live';
import { closeLeftPlays, notePlay } from '../plays';
import { MAX_RUNNING_GAMES, Phase, RunningGame } from './types';

/** A problem to show to the player, as opposed to a bug. */
export class GameError extends Error {
  constructor(message: string, public status = 409) {
    super(message);
  }
}

export const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const SEEN_EVERY_MS = 20 * 1000; // how often to note that a player is still here
export const ONLINE_MS = 45 * 1000;
export const AWAY_MS = 3 * 60 * 1000; // a phone locked for a moment shouldn't cost anyone their role
const RUNNING_MS = 10 * 60 * 1000; // a game is running while someone has had it open this recently
const EMPTY_MS = 3 * 60 * 1000; // a game nobody has joined gives its place up sooner
const TV_MS = 60 * 1000; // the TV drops a game this long after the last phone had it open, until one comes back
const MAX_RETRIES = 10;
const MAX_ROOMS = 200;
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O: they look like numbers

export const randomInt = (max: number) => crypto.getRandomValues(new Uint32Array(1))[0] % max;
export const randomItem = <T,>(items: ArrayLike<T>) => items[randomInt(items.length)];

export function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** The least a stored game needs for the shared parts to work. People who share a device have the same token. */
export type StoredRoom = {
  code: string;
  players: { id: string; token: string }[];
  /** The device of the game master: whoever started the game, unless someone took over. */
  master: string | null;
};

/** The columns kept beside a game's state. */
export type RoomColumns = { phase: Phase; paused: boolean };

const RUNNING = `phase != 'ended' AND (active_at > ?1 OR (active_at > ?2 AND json_array_length(state, '$.players') > 0))`;
const runningSince = (now: number) => [now - EMPTY_MS, now - RUNNING_MS];

/** A group's games in play, oldest first, so each keeps its place on the TV. */
export async function listRunning(group: string): Promise<RunningGame[]> {
  const now = Date.now();
  const { results } = await db()
    .prepare(
      `SELECT code, kind, phase, paused, json_array_length(state, '$.players') AS players, active_at
       FROM rooms WHERE ${RUNNING} AND group_id = ?3 ORDER BY rowid LIMIT ${MAX_RUNNING_GAMES}`
    )
    .bind(...runningSince(now), group)
    .all<{ code: string; kind: string; phase: Phase; paused: number; players: number; active_at: number }>();
  return results.map(({ active_at, ...row }) => ({ ...row, paused: !!row.paused, away: active_at <= now - TV_MS }));
}

/**
 * Saves a new game and returns its code, plus the private token of the device that
 * started it. `build` makes the state once the code and token are known.
 */
export async function createRoom(group: string, kind: string, build: (code: string, master: string) => StoredRoom) {
  const now = Date.now();
  const expired = now - ROOM_LIFETIME_MS;
  const [, , , , open, running] = await db().batch([
    closeLeftPlays(expired),
    db().prepare('DELETE FROM presence WHERE code IN (SELECT code FROM rooms WHERE updated_at < ?)').bind(expired),
    db().prepare('DELETE FROM seats WHERE code IN (SELECT code FROM rooms WHERE updated_at < ?)').bind(expired),
    db().prepare('DELETE FROM rooms WHERE updated_at < ?').bind(expired),
    db().prepare('SELECT COUNT(*) AS count FROM rooms'),
    db().prepare(`SELECT COUNT(*) AS count FROM rooms WHERE ${RUNNING} AND group_id = ?3`).bind(...runningSince(now), group),
  ]);
  if (running.results[0].count >= MAX_RUNNING_GAMES) {
    throw new GameError('Four games are already going. Join one of them, or ask its game master to end it.');
  }
  if (open.results[0].count >= MAX_ROOMS) throw new GameError('Too many games are open right now. Try again later.', 503);

  const master = randomHex(24);
  for (;;) {
    const code = Array.from({ length: 4 }, () => randomItem(CODE_LETTERS)).join('');
    const { meta } = await db()
      .prepare(
        `INSERT INTO rooms (code, version, updated_at, state, kind, phase, paused, active_at, group_id)
         VALUES (?, 1, ?, ?, ?, 'lobby', 0, ?, ?) ON CONFLICT DO NOTHING`
      )
      .bind(code, now, JSON.stringify(build(code, master)), kind, now, group)
      .run();
    if (!meta.changes) continue;
    await db().prepare('INSERT OR REPLACE INTO seats (code, token, players, is_master) VALUES (?, ?, ?, 1)').bind(code, master, '[]').run();
    tellGames(group);
    return { code, token: master };
  }
}

export async function loadRoom<Room>(code: string) {
  const row = await db()
    .prepare('SELECT version, state, kind, group_id FROM rooms WHERE code = ?')
    .bind(code.toUpperCase())
    .first<{ version: number; state: string; kind: string; group_id: string }>();
  if (!row) throw new GameError("There's no game with that code.", 404);
  return { room: JSON.parse(row.state) as Room, version: row.version, kind: row.kind, group: row.group_id };
}

const seatsOf = (room: StoredRoom) => {
  const seats = new Map<string, string[]>();
  if (room.master) seats.set(room.master, []);
  for (const player of room.players) seats.set(player.token, [...(seats.get(player.token) || []), player.id]);
  return JSON.stringify(Array.from(seats).sort());
};

/**
 * Applies a change to the latest copy of a game. If someone else's change was saved
 * in the meantime, it starts again from theirs, so neither is lost. When `change` returns
 * false there was nothing to do, and nothing is saved.
 */
export async function changeRoom<Room extends StoredRoom>(
  code: string,
  kind: string | null,
  change: (room: Room) => void | false,
  columns: (room: Room) => RoomColumns,
  prepare: (room: Room) => Room = (room) => room,
) {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const loaded = await loadRoom<Room>(code);
    if (kind && loaded.kind !== kind) throw new GameError("There's no game with that code.", 404);
    const room = prepare(loaded.room);
    const seatsBefore = seatsOf(room);
    const listedBefore = listing(room, columns);
    const phaseBefore = columns(room).phase;
    if (change(room) === false) return { room, version: loaded.version, group: loaded.group };
    const { phase, paused } = columns(room);
    const now = Date.now();
    const { meta } = await db()
      .prepare(
        `UPDATE rooms SET state = ?, version = version + 1, updated_at = ?, phase = ?, paused = ?, active_at = ?
         WHERE code = ? AND version = ?`
      )
      .bind(JSON.stringify(room), now, phase, paused ? 1 : 0, now, room.code, loaded.version)
      .run();
    if (meta.changes) {
      if (seatsOf(room) !== seatsBefore) await saveSeats(room);
      if (phase !== phaseBefore) await notePlay({ code: room.code, group: loaded.group, kind: loaded.kind }, phaseBefore, phase, room.players.length, now);
      tell(room.code, { topic: 'room', version: loaded.version + 1 });
      if (listing(room, columns) !== listedBefore) tellGames(loaded.group);
      return { room, version: loaded.version + 1, group: loaded.group };
    }
    await new Promise((resolve) => setTimeout(resolve, randomInt(40 * (attempt + 1))));
  }
  throw new GameError('Everyone tapped at once. Try that again.', 503);
}

/** What the list of running games says about this one. */
const listing = <Room extends StoredRoom>(room: Room, columns: (room: Room) => RoomColumns) =>
  JSON.stringify([columns(room), room.players.length]);

async function saveSeats(room: StoredRoom) {
  const seats: [string, string[]][] = JSON.parse(seatsOf(room));
  const save = db().prepare('INSERT INTO seats (code, token, players, is_master) VALUES (?, ?, ?, ?)');
  await db().batch([
    db().prepare('DELETE FROM seats WHERE code = ?').bind(room.code),
    ...seats.map(([token, players]) => save.bind(room.code, token, JSON.stringify(players), token === room.master ? 1 : 0)),
  ]);
}

/** When each player was last seen. */
export type Seen = Map<string, number>;

export async function loadSeen(code: string): Promise<Seen> {
  const { results } = await db()
    .prepare('SELECT player_id, seen_at FROM presence WHERE code = ?')
    .bind(code.toUpperCase())
    .all<{ player_id: string; seen_at: number }>();
  return new Map(results.map((row) => [row.player_id, row.seen_at]));
}

export const seenWithin = (seen: Seen, ms: number) => (id: string) => Date.now() - (seen.get(id) || 0) < ms;

/** Notes that the players on a device are here, which also keeps the game counted as running. */
export async function markSeen(code: string, playerIds: string[], seen: Seen) {
  const now = Date.now();
  const unseen = playerIds.filter((id) => now - (seen.get(id) || 0) > SEEN_EVERY_MS);
  playerIds.forEach((id) => seen.set(id, Math.max(now - SEEN_EVERY_MS, seen.get(id) || 0)));
  if (!unseen.length) return;
  const save = db().prepare('INSERT OR REPLACE INTO presence (code, player_id, seen_at) VALUES (?, ?, ?)');
  const [before] = await db().batch([
    db().prepare('SELECT active_at, group_id FROM rooms WHERE code = ?').bind(code),
    ...unseen.map((id) => save.bind(code, id, now)),
    db().prepare('UPDATE rooms SET active_at = ? WHERE code = ?').bind(now, code),
  ]);
  unseen.forEach((id) => seen.set(id, now));
  cameBack(before.results[0], now);
}

/** The TV had dropped this game, so tell it that someone is back. */
function cameBack(room: { active_at: number; group_id: string } | undefined, now: number) {
  if (room && room.active_at <= now - TV_MS) tellGames(room.group_id);
}

/**
 * Notes that the game master has the game open before anyone has joined, such as while its
 * QR code is up on the TV. Without this, a game with no players would look deserted.
 */
export async function markOpen(code: string) {
  const now = Date.now();
  const [before] = await db().batch([
    db().prepare('SELECT active_at, group_id FROM rooms WHERE code = ?').bind(code),
    db().prepare('UPDATE rooms SET active_at = ?1 WHERE code = ?2 AND active_at < ?3').bind(now, code, now - SEEN_EVERY_MS),
  ]);
  cameBack(before.results[0], now);
}

/** True when nobody on the game master's device has been seen for a while, so someone else may take over. */
export function masterAway(room: StoredRoom, seen: Seen) {
  const around = seenWithin(seen, AWAY_MS);
  return !room.players.some((p) => p.token === room.master && around(p.id));
}

export type Seat = { players: string[]; isMaster: boolean; paused: boolean; phase: Phase; kind: string };

/**
 * A quick check of a device's token: who it plays as, and whether the game is paused.
 * It doesn't read the game's state, so it's cheap enough to call several times a second.
 * Returns null when the token doesn't belong to the game.
 */
export async function seat(code: string, token: string | null): Promise<Seat | null> {
  if (!token) return null;
  const row = await db()
    .prepare(
      `SELECT s.players, s.is_master, r.paused, r.phase, r.kind FROM seats s JOIN rooms r ON r.code = s.code
       WHERE s.code = ? AND s.token = ?`
    )
    .bind(code.toUpperCase(), token)
    .first<{ players: string; is_master: number; paused: number; phase: Phase; kind: string }>();
  return row && { players: JSON.parse(row.players), isMaster: !!row.is_master, paused: !!row.paused, phase: row.phase, kind: row.kind };
}

/** Which kind of game a code belongs to, or null if the group has no such game. */
export async function kindOf(group: string, code: string) {
  const row = await db().prepare("SELECT kind FROM rooms WHERE code = ? AND group_id = ? AND phase != 'ended'").bind(code.toUpperCase(), group).first<{ kind: string }>();
  return row ? row.kind : null;
}
