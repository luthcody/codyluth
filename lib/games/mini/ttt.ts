// Tic-Tac-Toe. One round is over in a moment and often a draw, so it's first to two rounds,
// taking turns to start, and after five rounds whoever has won more.

import { GameError } from '../kit/store';
import { MiniRules, Seat, otherSeat } from './types';

export const TTT_TO_WIN = 2;
export const TTT_ROUNDS = 5;

type Board = { cells: (Seat | null)[]; line: number[] | null };
export type TttState = Board & {
  turn: Seat;
  /** Who started this round. */
  first: Seat;
  wins: [number, number];
  /** Finished rounds, draws included. */
  rounds: number;
  /** How the round before this one ended, so both can see the last move. */
  before: Board | null;
};

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

/** Every square of a finished line. One move can finish two. */
export function lineIn(cells: (Seat | null)[]): number[] | null {
  const lines = LINES.filter(([a, b, c]) => cells[a] !== null && cells[a] === cells[b] && cells[a] === cells[c]);
  return lines.length ? [...new Set(lines.flat())] : null;
}

const empty = () => Array<Seat | null>(9).fill(null);

function winner({ wins, rounds }: TttState): Seat | 'tie' | null {
  if (!wins.includes(TTT_TO_WIN) && rounds < TTT_ROUNDS) return null;
  return wins[0] === wins[1] ? 'tie' : wins[0] > wins[1] ? 0 : 1;
}

const ttt: MiniRules<TttState, TttState> = {
  start: (first) => ({ cells: empty(), line: null, turn: first, first, wins: [0, 0], rounds: 0, before: null }),
  play(state, seat, move) {
    if (seat !== state.turn) throw new GameError("It's not your turn.");
    const cell = move?.cell;
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) throw new GameError('Pick a square.', 400);
    // A tap meant for the round that just ended mustn't land in the new one.
    if (move.round !== state.rounds) throw new GameError('That round is over.');
    if (state.cells[cell] !== null) throw new GameError('That square is taken.');
    state.cells[cell] = seat;
    state.line = lineIn(state.cells);
    state.turn = otherSeat(seat);
    if (!state.line && state.cells.includes(null)) return;

    state.rounds += 1;
    if (state.line) state.wins[seat] += 1;
    if (winner(state) !== null) return; // the last board stays up
    state.before = { cells: state.cells, line: state.line };
    state.cells = empty();
    state.line = null;
    state.first = state.turn = otherSeat(state.first);
  },
  waitingOn: (state) => [state.turn],
  winner,
  view: (state) => state,
};

export default ttt;
