import { Stars } from './words';

export type Team = 'blue' | 'red';
export const TEAMS: Team[] = ['blue', 'red'];
export const otherTeam = (team: Team): Team => (team === 'blue' ? 'red' : 'blue');
export const TEAM_NAMES: Record<Team, string> = { blue: 'Blue', red: 'Red' };

/** teams: two teams and a steal. solo: no teams, one person draws and everyone else races. */
export type Mode = 'teams' | 'solo';

export type Settings = {
  mode: Mode;
  /** How many times each team draws, or each person when there are no teams. */
  turns: number;
  /** Seconds to draw and guess. */
  seconds: number;
  words: 'easy' | 'mixed' | 'hard';
};

export const TURN_OPTIONS = [1, 2, 3, 4, 6];
/** Teams need a drawer and a guesser each. Without teams, two people are enough. */
export const TEAM_PLAYERS = 4;
export const MAX_SOLO_TURNS = 30;
export const SECOND_OPTIONS = [60, 90, 120];
export const DEFAULT_SETTINGS: Settings = { mode: 'teams', turns: 3, seconds: 90, words: 'mixed' };

export type Choice = { word: string; stars: Stars };

export type Guess = { by: string; text: string; verdict: 'right' | 'close' | 'wrong'; steal: boolean };

/**
 * How a turn ended. "guessed": the drawer's team got it. "stolen": the other team did,
 * after time ran out. "missed": nobody did. "skipped": the game master moved the game on.
 */
export type Outcome = 'guessed' | 'stolen' | 'missed' | 'skipped';

export type Round = {
  n: number;
  team: Team;
  drawer: string;
  drawerName: string;
  word: string;
  stars: Stars;
  /** The drawing, for the gallery at the end. */
  sheet: string;
  outcome: Outcome;
  /** Who got it, and their name in case they leave later. */
  by: string | null;
  byName: string | null;
  /** Which team scored, and how much. With no teams, `points` went to whoever got it. */
  scorer: Team | null;
  points: number;
  /** With no teams: what the artist earned for a drawing someone could read. */
  drawerPoints: number;
};

/**
 * teams: everyone sees the line-ups and can switch. pick: the drawer chooses a word.
 * draw: the drawer draws and their team guesses. steal: time is up and the other team gets
 * one guess each. reveal: the answer. done: the final score.
 */
export type SketchPhase = 'teams' | 'pick' | 'draw' | 'steal' | 'reveal' | 'done';

/** Everything the server knows. Only view() decides what leaves it. */
export type State = {
  mode: Mode;
  phase: SketchPhase;
  teams: Record<string, Team>;
  /** Each player's own points, when there are no teams. */
  points: Record<string, number>;
  /** How many times each player has drawn, so the pencil goes round fairly. */
  drew: Record<string, number>;
  scores: Record<Team, number>;
  /** The turn being played, counting from 1. */
  n: number;
  total: number;
  turn: Team;
  drawer: string | null;
  choices: Choice[];
  rerolls: number;
  word: string | null;
  stars: Stars;
  /** A secret only the drawer's device is given. Strokes are refused without it. */
  pen: string | null;
  /** Names this turn's drawing. Everyone may know it; it's how screens fetch the strokes. */
  sheet: string | null;
  deadline: number | null;
  /** When drawing started, and how long there was, for the speed bonus. */
  drawStart: number;
  drawFor: number;
  guesses: Guess[];
  /** When each player last guessed, to stop a phone flooding the list. */
  lastGuess: Record<string, number>;
  /** Players on the other team who have used their one steal guess. */
  stole: string[];
  result: Round | null;
  history: Round[];
  used: string[];
};

/** What one device may see. */
export type View = {
  mode: Mode;
  phase: SketchPhase;
  teams: Record<string, Team>;
  scores: Record<Team, number>;
  points: Record<string, number>;
  n: number;
  total: number;
  turn: Team;
  drawer: string | null;
  deadline: number | null;
  drawFor: number;
  /** The length of each word of the answer, such as [3, 5] for "ice cream". */
  blanks: number[] | null;
  stars: Stars | null;
  /** The answer: only on the drawer's device until the turn is over. */
  word: string | null;
  choices: Choice[] | null;
  rerolls: number;
  pen: string | null;
  sheet: string | null;
  guesses: Guess[];
  stole: string[];
  result: Round | null;
  history: Round[];
  winner: Team | 'tie' | null;
  /** With no teams: whoever has the most points at the end. More than one is a tie. */
  winners: string[];
};

export const PICK_MS = 25 * 1000;
export const STEAL_MS = 20 * 1000;
export const REVEAL_MS = 12 * 1000;
export const MAX_GUESS_LENGTH = 30;
