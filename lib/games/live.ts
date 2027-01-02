// Live news: tells every screen that has a game open that something changed, the moment it does.
// The news doesn't say what changed, only where to look, so nothing secret can leak through it:
// a screen then asks for the latest as itself, the usual way. The one exception is a drawing in
// progress, which everyone may watch anyway. See LiveRoom in worker.ts.

import { keepGoing, liveRooms } from './cloudflare';
import { withinGroup } from './family';

export type News =
  /** The family game changed. */
  | { topic: 'room'; version: number }
  /** A mini game changed, or a challenge was made, answered or taken back (version 0 means it's gone). */
  | { topic: 'mini'; id: string; version: number; players: string[] }
  /** Sketch and Guess: the next strokes of the drawing called `sheet`. `ops` is what the artist's phone sent. */
  | { topic: 'ink'; sheet: string; seq: number; ms: number; ops: unknown[] }
  /** To a group's ALL_GAMES only: a game started, ended, or changed in the list of running games. */
  | { topic: 'games' };

/** Stands in for a game's code, for screens that show the list of running games. No real code has an I or an L in it. */
export const ALL_GAMES = 'LIST';

/** Tells a group's screens that its list of running games changed. */
export const tellGames = (group: string) => tell(withinGroup(ALL_GAMES, group), { topic: 'games' });

/** Sends news to everyone who has this game open. Never slows a move down or makes it fail: screens still check now and then. */
export function tell(code: string, news: News) {
  const rooms = liveRooms();
  if (!rooms) return; // tests, "next dev" and branch previews
  const room = rooms.get(rooms.idFromName(code));
  keepGoing(room.fetch('https://live/', { method: 'POST', body: JSON.stringify(news) }));
}

/** Drops everyone who is connected to these games. Used when the games are turned off. */
export async function hangUp(codes: string[]) {
  const rooms = liveRooms();
  if (!rooms) return;
  await Promise.allSettled(codes.map((code) => rooms.get(rooms.idFromName(code)).fetch('https://live/', { method: 'DELETE' })));
}
