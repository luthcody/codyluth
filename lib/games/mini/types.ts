// Mini games: quick duels between two players of a family game, for while they wait.
// They never touch the family game: they have their own table, and the family game decides
// who it needs (the `needs` rule), which pauses that player's mini game.

import { Person } from '../types';

export type MiniKind = 'rps' | 'four' | 'boxes' | 'race';

/** Which of the two players: 0 made the challenge, 1 accepted it. */
export type Seat = 0 | 1;
export const otherSeat = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

/** The rules of one mini game. `State` is plain JSON and only `view` decides what leaves the server. */
export type MiniRules<State = any, View = any> = {
  /** `first` goes first, where that matters. `people` is the family photo pool. */
  start(first: Seat, people: Person[]): State;
  /** Changes `state` in place. Throws GameError for a move that isn't allowed. */
  play(state: State, seat: Seat, move: any): void;
  /** Who can move now. */
  waitingOn(state: State): Seat[];
  /** Null while it's still going. */
  winner(state: State): Seat | 'tie' | null;
  view(state: State, seats: Seat[]): View;
};

/**
 * asked: waiting for a yes. declined: they said not now. playing. over: finished or stopped,
 * until both have seen it. done: both have.
 */
export type MiniStage = 'asked' | 'declined' | 'playing' | 'over' | 'done';

export type MiniInfo = {
  id: string;
  kind: MiniKind;
  /** Player ids, in seat order. */
  players: [string, string];
  stage: MiniStage;
  version: number;
  /** Whose move it is, as player ids. */
  waiting: string[];
  /** Players who don't have the mini game open. Theirs is paused. */
  closed: string[];
  /** Players who have seen the result and put it away. */
  dismissed: string[];
  winner: string | 'tie' | null;
  /** Who stopped before the end, if someone did. */
  quitBy: string | null;
};

/** Added to what a phone hears about its family game on every check. */
export type MiniSummary = {
  /** Everyone the family game is waiting for, or who should be watching it. */
  needed: string[];
  /** Everyone in the middle of a mini game. */
  busy: string[];
  /** The challenges and mini games of the players on this phone. */
  duels: MiniInfo[];
};

/** needed: the family game wants them. closed: they've put it away for now. offline: their phone is away. */
export type Away = 'needed' | 'closed' | 'offline';

export type MiniView<View = any> = {
  info: MiniInfo;
  /** What the mini game's `view` rule gives this phone. Null before it starts. */
  game: View | null;
  /** Who isn't at the table, and why. */
  away: Record<string, Away>;
  /** True when the family game needs someone on this phone. */
  needed: boolean;
  /** How many mini games each of the two has won against the other tonight. Only once it's over. */
  tally: Record<string, number> | null;
};
