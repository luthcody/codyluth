import { expect, it } from 'vitest';
import type { Play } from '../lib/games/plays';
import { byDay, byKind, counted, duration, summarize } from '../app/settings/games/stats-math';

const MIN = 60 * 1000;
const now = new Date(2027, 0, 10, 20, 0).getTime();
const play = (kind: string, minutesAgo: number, minutes: number | null, more: Partial<Play> = {}): Play => ({
  group: 'family', kind, players: 4, startedAt: now - minutesAgo * MIN, endedAt: minutes === null ? null : now - minutesAgo * MIN + minutes * MIN, finished: true, ...more,
});
const plays = [
  play('sketch', 3 * 24 * 60, 30),
  play('sketch', 60, 0.5), // dropped straight away
  play('bingo', 50, 10, { group: 'friends', players: 8 }),
  play('sketch', 40, 20, { finished: false }),
  play('fibs', 5, null),
];

it('leaves out games that never really started, other groups and older days', () => {
  expect(counted(plays, null, 0, now)).toHaveLength(4);
  expect(counted(plays, 'friends', 0, now).map((p) => p.kind)).toEqual(['bingo']);
  expect(counted(plays, null, now - 24 * 60 * MIN, now)).toHaveLength(3);
});

it('adds games up, overall and for each kind', () => {
  const shown = counted(plays, null, 0, now);
  expect(summarize(shown, now)).toEqual({ games: 4, time: 65 * MIN, typical: 15 * MIN, players: 4, finished: 3 });
  expect(byKind(shown, now).map((k) => [k.kind, k.games])).toEqual([['sketch', 2], ['bingo', 1], ['fibs', 1]]);
});

it('counts by day, with empty days in between', () => {
  expect(byDay(counted(plays, null, 0, now), 5, now).map((d) => d.games)).toEqual([0, 1, 0, 0, 3]);
});

it('says how long in words', () => {
  expect([0.4, 45, 65, 120, 700].map((m) => duration(m * MIN))).toEqual(['0 min', '45 min', '1 h 5 min', '2 h', '12 h']);
});
