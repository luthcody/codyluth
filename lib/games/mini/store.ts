// Where mini games are kept. They have their own table, so a busy duel never gets in the
// way of a move in the family game.

import { db } from '../cloudflare';
import { GameError, ROOM_LIFETIME_MS } from '../kit/store';
import { tell } from '../live';
import { MiniInfo, MiniSummary, isLounge } from './types';

/** `game` is the mini game's own state, or null before it has started. */
export type Duel = { info: MiniInfo; game: any };

/** Without a family game to end it, a mini game both have walked away from mustn't keep them "busy" all day. */
const LOUNGE_IDLE_MS = 2 * 60 * 60 * 1000;

type Row = { version: number; info: string; game: string | null };

const parse = (row: Row): Duel => ({ info: { ...JSON.parse(row.info), version: row.version }, game: row.game && JSON.parse(row.game) });

/** Every challenge and mini game in a family game that someone may still want to see. */
export async function listDuels(code: string): Promise<MiniInfo[]> {
  const { results } = await db()
    .prepare("SELECT version, info FROM duels WHERE code = ? AND stage IN ('asked', 'declined', 'playing', 'over') AND (stage != 'playing' OR updated_at > ?) ORDER BY updated_at DESC")
    .bind(code, isLounge(code) ? Date.now() - LOUNGE_IDLE_MS : 0)
    .all<{ version: number; info: string }>();
  return results.map((row) => ({ ...JSON.parse(row.info), version: row.version }));
}

/** What the phone of the players `mine` should know. Mini games with someone who has left the family game are gone. */
export async function summarize(code: string, mine: string[], players: { id: string }[], needed: string[]): Promise<MiniSummary | null> {
  if (!mine.length) return null;
  const here = (id: string) => players.some((p) => p.id === id);
  const duels = (await listDuels(code)).filter((duel) => duel.players.every(here));
  const wants = (duel: MiniInfo) =>
    duel.stage === 'declined'
      ? mine.includes(duel.players[0])
      : duel.players.some((id) => mine.includes(id) && !duel.dismissed.includes(id));
  return {
    needed,
    busy: duels.filter((duel) => duel.stage === 'playing').flatMap((duel) => duel.players),
    duels: duels.filter(wants),
  };
}

export async function loadDuel(code: string, id: unknown): Promise<Duel> {
  const row = typeof id === 'string' ? await db().prepare('SELECT version, info, game FROM duels WHERE id = ? AND code = ?').bind(id, code).first<Row>() : null;
  if (!row) throw new GameError('That mini game is gone.', 404);
  return parse(row);
}

export async function addDuel(code: string, { info, game }: Duel) {
  const now = Date.now();
  await db().batch([
    db().prepare('DELETE FROM duels WHERE updated_at < ?').bind(now - ROOM_LIFETIME_MS),
    db().prepare("DELETE FROM presence WHERE code LIKE 'MINI:%' AND seen_at < ?").bind(now - ROOM_LIFETIME_MS),
    db()
      .prepare('INSERT INTO duels (id, code, stage, version, info, game, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(info.id, code, info.stage, info.version, JSON.stringify(info), game && JSON.stringify(game), now),
  ]);
  announce(code, info);
}

export async function removeDuel(code: string, info: MiniInfo) {
  await db().prepare('DELETE FROM duels WHERE id = ?').bind(info.id).run();
  announce(code, { ...info, version: 0 });
}

const announce = (code: string, { id, version, players }: MiniInfo) => tell(code, { topic: 'mini', id, version, players });

/** Changes a mini game and saves it, starting over if the other player got in first. `change` returns false to leave it be. */
export async function changeDuel(code: string, id: unknown, change: (duel: Duel) => void | false): Promise<Duel> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const duel = await loadDuel(code, id);
    const { version } = duel.info;
    if (change(duel) === false) return duel;
    duel.info.version = version + 1;
    const { meta } = await db()
      .prepare('UPDATE duels SET stage = ?, version = ?, info = ?, game = ?, updated_at = ? WHERE id = ? AND version = ?')
      .bind(duel.info.stage, version + 1, JSON.stringify(duel.info), duel.game && JSON.stringify(duel.game), Date.now(), duel.info.id, version)
      .run();
    if (meta.changes) {
      announce(code, duel.info);
      return duel;
    }
  }
  throw new GameError('You both tapped at once. Try that again.', 503);
}

/** How many mini games two players have won against each other in this family game. */
export async function tallyOf(code: string, [a, b]: [string, string]) {
  const { results } = await db()
    .prepare("SELECT info FROM duels WHERE code = ? AND stage IN ('over', 'done')")
    .bind(code)
    .all<{ info: string }>();
  const wins: Record<string, number> = { [a]: 0, [b]: 0 };
  for (const { info } of results) {
    const { players, winner } = JSON.parse(info) as MiniInfo;
    if (players.includes(a) && players.includes(b) && winner && winner in wins) wins[winner] += 1;
  }
  return wins;
}
