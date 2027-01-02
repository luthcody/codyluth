// Leaderboards: each person's games, wins and points for each kind of game. Someone who is in two
// groups is a different person in each, so every group has its own leaderboards.

import { db } from '../cloudflare';
import { Person } from '../types';

/** How one player did in a finished game. */
export type Result = { playerId: string; points: number; won: boolean };

export type LeaderboardRow = { person: Person; games: number; wins: number; points: number };

const whole = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0);

/** Adds a finished game to the totals. Players who joined as guests have no person, and are left out. */
export async function recordResults(kind: string, players: { id: string; person?: Person | null }[], results: Result[]) {
  const now = Date.now();
  const save = db().prepare(
    `INSERT INTO scores (kind, person_id, games, wins, points, updated_at) VALUES (?, ?, 1, ?, ?, ?)
     ON CONFLICT (kind, person_id) DO UPDATE SET
       games = games + 1, wins = wins + excluded.wins, points = points + excluded.points, updated_at = excluded.updated_at`
  );
  const rows = new Map<string, Result>();
  for (const result of Array.isArray(results) ? results : []) {
    const person = players.find((p) => p.id === result?.playerId)?.person;
    if (person) rows.set(person.id, result);
  }
  if (!rows.size) return;
  await db().batch(Array.from(rows, ([personId, result]) => save.bind(kind, personId, result.won ? 1 : 0, whole(result.points), now)));
}

/** A group's best players of one kind of game: most wins first, then most points. People since removed from the pool drop out. */
export async function leaderboard(group: string, kind: string, limit = 20): Promise<LeaderboardRow[]> {
  const { results } = await db()
    .prepare(
      `SELECT p.id, p.name, p.focus, p.version, s.games, s.wins, s.points
       FROM scores s JOIN people p ON p.id = s.person_id
       WHERE s.kind = ? AND p.group_id = ? ORDER BY s.wins DESC, s.points DESC, s.games, p.name LIMIT ?`
    )
    .bind(kind, group, limit)
    .all<{ id: string; name: string; focus: string; version: number; games: number; wins: number; points: number }>();
  return results.map(({ id, name, focus, version, games, wins, points }) => ({
    person: { id, name, focus: JSON.parse(focus), version },
    games,
    wins,
    points,
  }));
}
