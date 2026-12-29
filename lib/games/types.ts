export type Team = 'blue' | 'red';
export type WrongGuessRule = 'turn' | 'game';

/** Which part of the photo to show: x/y are percentages, zoom is a multiplier. */
export type Focus = { x: number; y: number; zoom: number };

export type Person = { id: string; name: string; focus: Focus };

export type LogEntry =
  | { kind: 'question'; team: Team; by: string; text: string; answer: 'yes' | 'no' | null }
  | { kind: 'guess'; team: Team; by: string; personName: string; correct: boolean };

/** What one player is allowed to see. The other team's person is only included once the game is over. */
export type RoomView = {
  code: string;
  version: number;
  phase: 'lobby' | 'ask' | 'answer' | 'over';
  wrongGuess: WrongGuessRule;
  turn: Team;
  winner: Team | null;
  players: { id: string; name: string; team: Team; online: boolean }[];
  me: { id: string; name: string; team: Team } | null;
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
};

export const BOARD_SIZE = 24;
export const MIN_PEOPLE = 4;
export const DEFAULT_FOCUS: Focus = { x: 50, y: 30, zoom: 1 };
export const otherTeam = (team: Team): Team => (team === 'blue' ? 'red' : 'blue');
