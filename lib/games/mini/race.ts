// Face Race: find the right family face twelve times, as fast as you can. Each player runs
// it on their own phone when it suits them, and the phone sends the time. The quicker one wins.

import { GameError, randomInt, shuffle } from '../kit/store';
import { Person, UNNAMED } from '../types';
import { MiniRules, Seat } from './types';

export const FINDS = 12;
export const MISS_MS = 2000; // added for each wrong tap
const MIN_FACES = 6;
const MAX_FACES = 9;
const LONGEST_MS = 60 * 60 * 1000;

export type Run = { ms: number; misses: number; total: number };
export type RaceState = {
  people: Person[];
  /** For each find: the order the faces are laid out in, and which one to tap. */
  finds: { order: number[]; target: number }[];
  runs: [Run | null, Run | null];
};

const race: MiniRules<RaceState, RaceState> = {
  start(_first, pool) {
    const named = pool.filter((person) => person.name && person.name !== UNNAMED);
    if (named.length < MIN_FACES) throw new GameError(`Face Race needs at least ${MIN_FACES} family photos with names.`);
    const people = shuffle(named).slice(0, named.length >= MAX_FACES ? MAX_FACES : MIN_FACES);
    const places = people.map((_, i) => i);
    const finds: RaceState['finds'] = [];
    for (let i = 0; i < FINDS; i++) {
      const fresh = places.filter((place) => place !== finds[i - 1]?.target);
      finds.push({ order: shuffle(places), target: fresh[randomInt(fresh.length)] });
    }
    return { people, finds, runs: [null, null] };
  },
  play(state, seat, move) {
    if (state.runs[seat]) throw new GameError("You've already had your run.");
    const { ms, misses } = move || {};
    if (!Number.isFinite(ms) || ms < FINDS * 100 || ms > LONGEST_MS || !Number.isInteger(misses) || misses < 0 || misses > 999) {
      throw new GameError("That run didn't count.", 400);
    }
    state.runs[seat] = { ms: Math.round(ms), misses, total: Math.round(ms) + misses * MISS_MS };
  },
  waitingOn: (state) => ([0, 1] as Seat[]).filter((seat) => !state.runs[seat]),
  winner(state) {
    const [a, b] = state.runs;
    if (!a || !b) return null;
    return a.total === b.total ? 'tie' : a.total < b.total ? 0 : 1;
  },
  view: (state) => state,
};

export default race;
