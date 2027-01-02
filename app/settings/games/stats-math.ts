import type { Play } from '../../../lib/games/plays';

/** A game that was started and dropped within this long never really started, and isn't counted. */
export const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type Summary = {
  games: number;
  /** All the time spent playing, in milliseconds. */
  time: number;
  /** The usual length of a game and number of players: the middle one, so one marathon doesn't skew it. */
  typical: number;
  players: number;
  /** How many were played to the end. */
  finished: number;
};

const middle = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};

export const lengthOf = (play: Play, now: number) => (play.endedAt ?? now) - play.startedAt;

/** The plays worth counting: in this group (or all), since `since`, and not dropped straight away. */
export function counted(plays: Play[], group: string | null, since: number, now: number) {
  return plays.filter((play) => (!group || play.group === group) && play.startedAt >= since && (play.endedAt === null || lengthOf(play, now) >= MIN_MS));
}

export function summarize(plays: Play[], now: number): Summary {
  const lengths = plays.map((play) => lengthOf(play, now));
  return {
    games: plays.length,
    time: lengths.reduce((sum, length) => sum + length, 0),
    typical: middle(lengths),
    players: middle(plays.map((play) => play.players)),
    finished: plays.filter((play) => play.finished).length,
  };
}

/** A summary for each kind of game, most played first. */
export function byKind(plays: Play[], now: number) {
  const kinds = [...new Set(plays.map((play) => play.kind))];
  return kinds
    .map((kind) => ({ kind, ...summarize(plays.filter((play) => play.kind === kind), now) }))
    .sort((a, b) => b.games - a.games || b.time - a.time);
}

/** How many games started on each of the last `days` days, in this device's time zone, oldest first. */
export function byDay(plays: Play[], days: number, now: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const result = Array.from({ length: days }, (_, i) => {
    const day = new Date(start);
    day.setDate(day.getDate() - (days - 1 - i));
    return { day: day.getTime(), games: 0, time: 0 };
  });
  for (const play of plays) {
    const at = new Date(play.startedAt);
    at.setHours(0, 0, 0, 0);
    const found = result.find((one) => one.day === at.getTime());
    if (found) {
      found.games += 1;
      found.time += lengthOf(play, now);
    }
  }
  return result;
}

/** "45 min", "1 h 5 min", "12 h". */
export function duration(ms: number) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours >= 10 || !(minutes % 60) ? `${Math.round(minutes / 60)} h` : `${hours} h ${minutes % 60} min`;
}

export const sinceDays = (days: number, now: number) => now - days * DAY_MS;
