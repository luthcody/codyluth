// Live news: tells every screen that has a game open that something changed, the moment it does.
// The news never says what changed, only where to look, so nothing secret can leak through it:
// a screen then asks for the latest as itself, the usual way. See LiveRoom in worker.ts.

import { keepGoing, liveRooms } from './cloudflare';

export type News =
  /** The family game changed. */
  | { topic: 'room'; version: number }
  /** A mini game changed, or a challenge was made, answered or taken back (version 0 means it's gone). */
  | { topic: 'mini'; id: string; version: number; players: string[] };

/** Sends news to everyone who has this game open. Never slows a move down or makes it fail: screens still check now and then. */
export function tell(code: string, news: News) {
  const rooms = liveRooms();
  if (!rooms) return; // tests, "next dev" and branch previews
  const room = rooms.get(rooms.idFromName(code));
  keepGoing(room.fetch('https://live/', { method: 'POST', body: JSON.stringify(news) }));
}
