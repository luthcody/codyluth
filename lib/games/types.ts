import type { MiniSummary } from './mini/types';

export type Team = 'blue' | 'red';
export type WrongGuessRule = 'turn' | 'game';

/** Which part of the photo to show: x/y are percentages, zoom is a multiplier. */
export type Focus = { x: number; y: number; zoom: number };

/** `version` goes up whenever the picture changes. Pass the whole person to <Face> so it shows the latest one. */
export type Person = { id: string; name: string; focus: Focus; version?: number };

/** waiting: not drawn yet. working: being drawn now. off: someone chose to keep the photo. */
export type CartoonStatus = 'waiting' | 'working' | 'done' | 'failed' | 'off';

/** What the photo page knows about someone, on top of what the games need. */
export type PoolPerson = Person & { cartoon: CartoonStatus; hasOriginal: boolean };

/** The name people have until someone types one. */
export const UNNAMED = 'New person';

export type LogEntry =
  | { kind: 'question'; team: Team; by: string; text: string; answer: 'yes' | 'no' | null }
  | { kind: 'guess'; team: Team; by: string; personName: string; correct: boolean };

/** `person` is the family member the player picked, or null for a guest who typed a name. */
export type PlayerInfo = { id: string; name: string; team: Team; person?: Person | null };

/** A teammate's idea for one face: flip it down, or leave it (or put it back) up. */
export type Suggestion = { by: string; personId: string; down: boolean };

/** Who the captain wants to guess, and which teammates have agreed so far. */
export type Proposal = { personId: string; agreed: string[] };

/** What one player is allowed to see. The other team's person is only included once the game is over. */
export type RoomView = {
  code: string;
  version: number;
  phase: 'lobby' | 'ask' | 'answer' | 'flip' | 'over';
  wrongGuess: WrongGuessRule;
  turn: Team;
  winner: Team | null;
  players: { id: string; name: string; team: Team; online: boolean; person?: Person | null }[];
  /** Everyone playing on this device. People who share one are always on the same team. */
  mine: PlayerInfo[];
  /** Who this device plays as unless told otherwise: the captain when that's one of them, or the first to join. */
  me: PlayerInfo | null;
  /** Who asks and flips for each team this turn, or on their next one. */
  captains: Record<Team, string | null>;
  /** Only ever this player's own team's suggestions and proposed guess. */
  suggestions: Suggestion[];
  proposal: Proposal | null;
  /** The last proposed guess a teammate said no to this turn. */
  refused: { by: string; personName: string } | null;
  /** True while the team whose turn it is decides on a guess. Doesn't say who. */
  agreeing: boolean;
  board: Person[];
  down: string[];
  opponentUp: number;
  /** How many people each team still has standing. */
  left: Record<Team, number>;
  mySecret: string | null;
  theirSecret: string | null;
  /** Both teams' people, for anyone watching. Null until the game is over. */
  reveal: Record<Team, string | null> | null;
  log: LogEntry[];
  /** The game master has stopped the clock. Nobody can move until they carry on. */
  paused: boolean;
  /** The game master has closed the game for good. */
  ended: boolean;
  /** The game master is whoever started the game. They can pause it and help it along, never change its result. */
  masterName: string | null;
  isMaster: boolean;
  /** True when the game master has been gone long enough for someone else to take over. */
  masterAway: boolean;
  /** Mini games between players who are waiting. Null on a TV. */
  minis: MiniSummary | null;
};

export const TEAMS: Team[] = ['blue', 'red'];
export const BOARD_SIZE = 24;
export const MIN_PEOPLE = 4;
export const DEFAULT_FOCUS: Focus = { x: 50, y: 30, zoom: 1 };
export const otherTeam = (team: Team): Team => (team === 'blue' ? 'red' : 'blue');
