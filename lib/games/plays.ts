// A record of each game that was played, for the owner's stats: which game, which group, how
// long and how many people. Rooms themselves are deleted after a day.

import { db } from './cloudflare';
import type { Phase } from './kit/types';

export type Play = {
  group: string;
  kind: string;
  players: number;
  startedAt: number;
  /** Null while it's still being played. */
  endedAt: number | null;
  /** True if it was played to its end, and not ended early or left. */
  finished: boolean;
};

const KEEP_MS = 400 * 24 * 60 * 60 * 1000;
const MAX_PLAYS = 5000;
/** A game nobody has touched for this long was left, and ended when it was last touched. */
const LEFT_MS = 15 * 60 * 1000;

/**
 * Notes that a game started, stopped, or gained players. Called after every saved change, but
 * only writes when one of those happened. Never gets in the way of the game itself.
 */
export async function notePlay(room: { code: string; group: string; kind: string }, before: Phase, after: Phase, players: number, now = Date.now()) {
  try {
    if (after === 'playing' && before !== 'playing') {
      await db().batch([
        // One left open by mistake, so the new one can start.
        db().prepare('UPDATE plays SET ended_at = ? WHERE code = ? AND ended_at IS NULL').bind(now, room.code),
        db()
          .prepare('INSERT INTO plays (code, group_id, kind, players, started_at) VALUES (?, ?, ?, ?, ?)')
          .bind(room.code, room.group, room.kind, players, now),
      ]);
    } else if (before === 'playing' && after !== 'playing') {
      await db()
        .prepare('UPDATE plays SET ended_at = ?, finished = ?, players = MAX(players, ?) WHERE code = ? AND ended_at IS NULL')
        .bind(now, after === 'over' ? 1 : 0, players, room.code)
        .run();
    }
  } catch (error) {
    console.error("Couldn't note a play:", error);
  }
}

/** Closes the plays of games that are about to be deleted, at the time they were last touched. Goes in a batch, before the delete. */
export const closeLeftPlays = (expired: number) =>
  db()
    .prepare(
      `UPDATE plays SET ended_at = MAX(started_at, (SELECT updated_at FROM rooms WHERE rooms.code = plays.code))
       WHERE ended_at IS NULL AND code IN (SELECT code FROM rooms WHERE updated_at < ?)`
    )
    .bind(expired);

/** Every play since `since`, oldest first. Only for the owner. */
export async function listPlays(since: number, now = Date.now()): Promise<Play[]> {
  const { results } = await db()
    .prepare(
      `SELECT p.group_id, p.kind, p.started_at, p.ended_at, p.finished, r.updated_at,
         MAX(p.players, CASE WHEN p.ended_at IS NULL THEN COALESCE(json_array_length(r.state, '$.players'), 0) ELSE 0 END) AS players
       FROM plays p LEFT JOIN rooms r ON r.code = p.code AND p.ended_at IS NULL
       WHERE p.started_at >= ? ORDER BY p.started_at LIMIT ?`
    )
    .bind(Math.max(since, now - KEEP_MS), MAX_PLAYS)
    .all<{ group_id: string; kind: string; players: number; started_at: number; ended_at: number | null; finished: number; updated_at: number | null }>();
  return results.map((row) => {
    // Still open, but its game is gone or has been left alone: it ended when it was last touched.
    const left = row.ended_at === null && (row.updated_at === null || row.updated_at < now - LEFT_MS);
    return {
      group: row.group_id,
      kind: row.kind,
      players: row.players,
      startedAt: row.started_at,
      endedAt: left ? Math.max(row.started_at, row.updated_at ?? row.started_at) : row.ended_at,
      finished: !!row.finished,
    };
  });
}
