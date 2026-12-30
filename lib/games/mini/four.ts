// Four in a Row: drop a disc in a column, first to line up four wins.

import { GameError } from '../kit/store';
import { MiniRules, Seat, otherSeat } from './types';

export const COLUMNS = 7;
export const ROWS = 6;

/** `cells` runs left to right from the top row. */
export type FourState = { cells: (Seat | null)[]; turn: Seat; last: number | null; line: number[] | null };

/** The four or more squares in a row through `at`, or null. */
export function lineThrough(cells: (Seat | null)[], at: number): number[] | null {
  const seat = cells[at];
  const reach = (dx: number, dy: number) => {
    const found: number[] = [];
    let x = (at % COLUMNS) + dx;
    let y = Math.floor(at / COLUMNS) + dy;
    while (x >= 0 && x < COLUMNS && y >= 0 && y < ROWS && cells[y * COLUMNS + x] === seat) {
      found.push(y * COLUMNS + x);
      x += dx;
      y += dy;
    }
    return found;
  };
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const line = [...reach(-dx, -dy).reverse(), at, ...reach(dx, dy)];
    if (line.length >= 4) return line;
  }
  return null;
}

const isFull = (state: FourState) => state.cells.every((cell) => cell !== null);

const four: MiniRules<FourState, FourState> = {
  start: (first) => ({ cells: Array(COLUMNS * ROWS).fill(null), turn: first, last: null, line: null }),
  play(state, seat, move) {
    if (seat !== state.turn) throw new GameError("It's not your turn.");
    const column = move?.column;
    if (!Number.isInteger(column) || column < 0 || column >= COLUMNS) throw new GameError('Pick a column.', 400);
    let row = ROWS - 1;
    while (row >= 0 && state.cells[row * COLUMNS + column] !== null) row--;
    if (row < 0) throw new GameError('That column is full.');
    const at = row * COLUMNS + column;
    state.cells[at] = seat;
    state.last = at;
    state.line = lineThrough(state.cells, at);
    state.turn = otherSeat(seat);
  },
  waitingOn: (state) => [state.turn],
  winner: (state) => (state.line ? state.cells[state.line[0]] : isFull(state) ? 'tie' : null),
  view: (state) => state,
};

export default four;
