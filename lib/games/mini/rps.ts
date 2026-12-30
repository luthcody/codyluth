// Rock Paper Scissors, first to three. Both pick in secret; nothing shows until both have.

import { GameError } from '../kit/store';
import { MiniRules, Seat } from './types';

export const THROWS = ['rock', 'paper', 'scissors'] as const;
export type Throw = (typeof THROWS)[number];
export const RPS_TO_WIN = 3;

export type RpsState = { picks: [Throw | null, Throw | null]; rounds: [Throw, Throw][] };
export type RpsView = {
  rounds: [Throw, Throw][];
  wins: [number, number];
  picked: [boolean, boolean];
  /** Only this phone's own picks. */
  picks: [Throw | null, Throw | null];
};

/** Who wins one round, or null for a draw. */
export function beats([a, b]: [Throw, Throw]): Seat | null {
  if (a === b) return null;
  return (THROWS.indexOf(a) - THROWS.indexOf(b) + 3) % 3 === 1 ? 0 : 1;
}

export const winsOf = (rounds: [Throw, Throw][]): [number, number] => {
  const winners = rounds.map(beats);
  return [winners.filter((w) => w === 0).length, winners.filter((w) => w === 1).length];
};

const rps: MiniRules<RpsState, RpsView> = {
  start: () => ({ picks: [null, null], rounds: [] }),
  play(state, seat, move) {
    if (!THROWS.includes(move?.pick)) throw new GameError('Pick rock, paper or scissors.', 400);
    if (state.picks[seat]) throw new GameError("You've already picked.");
    state.picks[seat] = move.pick;
    const [a, b] = state.picks;
    if (!a || !b) return;
    state.rounds.push([a, b]);
    state.picks = [null, null];
  },
  waitingOn: (state) => ([0, 1] as Seat[]).filter((seat) => !state.picks[seat]),
  winner(state) {
    const seat = winsOf(state.rounds).indexOf(RPS_TO_WIN);
    return seat < 0 ? null : (seat as Seat);
  },
  view: (state, seats) => ({
    rounds: state.rounds,
    wins: winsOf(state.rounds),
    picked: [!!state.picks[0], !!state.picks[1]],
    picks: [seats.includes(0) ? state.picks[0] : null, seats.includes(1) ? state.picks[1] : null],
  }),
};

export default rps;
