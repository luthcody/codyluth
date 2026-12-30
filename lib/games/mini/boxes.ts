// Dots and Boxes: draw a line between two dots. Close a box and it's yours, and you go again.

import { GameError } from '../kit/store';
import { MiniRules, Seat, otherSeat } from './types';

export const SIDE = 4; // boxes along each side
export const FLAT = SIDE * (SIDE + 1); // how many lines run across; they come first in `lines`

export type BoxesState = {
  /** Who drew each line: first those across, row by row, then those down, row by row. */
  lines: (Seat | null)[];
  /** Who closed each box. */
  boxes: (Seat | null)[];
  turn: Seat;
  last: number | null;
};

/** The four lines around a box. */
export function linesAround(box: number) {
  const x = box % SIDE;
  const y = Math.floor(box / SIDE);
  const left = FLAT + y * (SIDE + 1) + x;
  return [box, box + SIDE, left, left + 1];
}

export const boxCount = (state: BoxesState, seat: Seat) => state.boxes.filter((owner) => owner === seat).length;

const boxes: MiniRules<BoxesState, BoxesState> = {
  start: (first) => ({ lines: Array(FLAT * 2).fill(null), boxes: Array(SIDE * SIDE).fill(null), turn: first, last: null }),
  play(state, seat, move) {
    if (seat !== state.turn) throw new GameError("It's not your turn.");
    const line = move?.line;
    if (!Number.isInteger(line) || line < 0 || line >= state.lines.length) throw new GameError('Pick a line.', 400);
    if (state.lines[line] !== null) throw new GameError('That line is already drawn.');
    state.lines[line] = seat;
    state.last = line;
    let closed = false;
    state.boxes.forEach((owner, box) => {
      if (owner !== null || linesAround(box).some((side) => state.lines[side] === null)) return;
      state.boxes[box] = seat;
      closed = true;
    });
    if (!closed) state.turn = otherSeat(seat);
  },
  waitingOn: (state) => [state.turn],
  winner(state) {
    if (state.boxes.includes(null)) return null;
    const lead = boxCount(state, 0) - boxCount(state, 1);
    return lead === 0 ? 'tie' : lead > 0 ? 0 : 1;
  },
  view: (state) => state,
};

export default boxes;
