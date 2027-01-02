// Mini games with no family game around them: anyone on the games page can challenge anyone in
// the family. It works like one endless family game that never needs anybody.

import { db } from '../cloudflare';
import { withinGroup } from '../family';
import { ONLINE_MS, ROOM_LIFETIME_MS, loadSeen, markSeen, seenWithin } from '../kit/store';
import { KitPlayer } from '../kit/types';
import { cleanName, listPeople } from '../people';
import { UNNAMED } from '../types';
import { summarize } from './store';
import { GUEST, LOUNGE, LoungeView } from './types';

const MAX_ON_ONE_PHONE = 12;

/** The family members and guests on the asking phone. Nobody joins the lounge, so the phone says who it has each time. */
function idsFrom(header: string | null) {
  try {
    const ids = (header || '').split(',').map((id) => decodeURIComponent(id));
    return [...new Set(ids)].slice(0, MAX_ON_ONE_PHONE);
  } catch {
    return [];
  }
}

/** Family members who are in a family game right now, by their id in the family photos. */
async function playingNow(group: string): Promise<string[]> {
  const { results } = await db()
    .prepare(
      `SELECT DISTINCT json_extract(p.value, '$.person.id') AS id
       FROM rooms r, json_each(r.state, '$.players') p
       JOIN presence s ON s.code = r.code AND s.player_id = json_extract(p.value, '$.id')
       WHERE r.group_id = ?2 AND r.phase != 'ended' AND r.active_at > ?1 AND s.seen_at > ?1`
    )
    .bind(Date.now() - ONLINE_MS, group)
    .all<{ id: string | null }>();
  return results.flatMap(({ id }) => id ?? []);
}

export async function enterLounge(group: string, header: string | null) {
  const code = withinGroup(LOUNGE, group);
  const [people, seen, playing] = await Promise.all([listPeople(group), loadSeen(code), playingNow(group)]);
  const isGuest = (id: string) => id.startsWith(GUEST) && id === GUEST + cleanName(id.slice(GUEST.length), 20) && id !== GUEST;
  const mine = idsFrom(header).filter((id) => isGuest(id) || people.some((p) => p.id === id));
  await markSeen(code, mine, seen);

  const online = seenWithin(seen, ONLINE_MS);
  const recent = seenWithin(seen, ROOM_LIFETIME_MS);
  const players: KitPlayer[] = [
    ...people
      .filter((p) => p.name !== UNNAMED || mine.includes(p.id))
      .map((person) => ({ id: person.id, name: person.name, online: online(person.id), person })),
    ...[...seen.keys()]
      .filter((id) => id.startsWith(GUEST) && recent(id))
      .map((id) => ({ id, name: id.slice(GUEST.length), online: online(id), person: null })),
  ];
  return { code, mine, room: { players, needed: [], playing } };
}

/** Everything the games page needs to show who's around and what they're up to. */
export async function viewLounge(group: string, header: string | null): Promise<LoungeView> {
  const { code, mine, room } = await enterLounge(group, header);
  return { players: room.players, mine, playing: room.playing, minis: await summarize(code, mine, room.players, []) };
}
