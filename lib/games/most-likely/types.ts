import { Person } from '../types';

/** What the game master can set in the lobby. */
export type Settings = {
  /** How many questions a game has. */
  rounds: number;
  /** How long everyone gets to vote on each one. */
  seconds: number;
  /** Whether the reveal shows who voted for whom, or only the totals. */
  showVoters: boolean;
  /** Ids of the people to vote on. Empty means a random handful from the photo pool. */
  lineup: string[];
};

/** `by` is the name of whoever wrote the question, or null for one of the game's own. */
export type Question = { text: string; by: string | null; byId?: string };

/** How one person did on one question. `voters` is empty when the game keeps ballots anonymous. */
export type Tally = { personId: string; count: number; voters: { id: string; name: string }[] };

export type RoundResult = {
  round: number;
  question: { text: string; by: string | null };
  /** Everyone who got a vote, most votes first. */
  tally: Tally[];
  /** Whoever got the most votes. More than one person when it's a tie. */
  winners: string[];
  /** Ids of the players who picked a winner. */
  agreed: string[];
  votes: number;
};

/** `intro` is the few seconds before the first question, while the game finds questions this family hasn't had. */
export type Phase = 'intro' | 'ask' | 'reveal' | 'awards';

/** Everything saved for one game. Plain JSON, and it never leaves the server. */
export type State = {
  phase: Phase;
  rounds: number;
  seconds: number;
  showVoters: boolean;
  /** Everyone who can come up in this game. Dealt when the game starts. */
  pool?: Person[];
  /** True when the game master chose those people, so every question shows all of them. */
  picked?: boolean;
  /** Who can be voted for on the current question. Dealt afresh, in a new order, for each one. */
  lineup: Person[];
  /** Questions still to come, next one first, with spares for skipping at the end. */
  deck: Question[];
  round: number;
  question: Question | null;
  /** Player id to the person they picked. Never sent to anyone until the reveal. */
  votes: Record<string, string>;
  /** On the game clock: when the current question was asked. */
  askedAt: number | null;
  /** On the game clock: when voting closes, or when the reveal moves on. Null while waiting for a first vote. */
  deadline: number | null;
  /** On the game clock: when the current reveal began. */
  revealedAt: number | null;
  history: RoundResult[];
  /** Whether the questions have been swapped for ones this family hasn't seen: being fetched, or done. */
  fresh?: 'asking' | 'done';
};

export type Award = { title: string; detail: string; personId?: string; playerId?: string; playerName?: string };

/** What one device, or the TV, is allowed to see. */
export type View = {
  phase: Phase;
  round: number;
  rounds: number;
  seconds: number;
  showVoters: boolean;
  /** Who can be voted for on this question. It changes every question. */
  lineup: Person[];
  /** The lineup plus anyone voted for earlier in the game, for showing past results. */
  people: Person[];
  question: { text: string; by: string | null } | null;
  deadline: number | null;
  revealedAt: number | null;
  /** Ids of the players who have voted so far. Not who for. */
  voted: string[];
  /** Only this device's own picks, by player id. Empty for the TV. */
  myVotes: Record<string, string>;
  /** The question just revealed. Null while voting. */
  result: RoundResult | null;
  history: RoundResult[];
  /** Points for agreeing with the room, by player id. */
  scores: Record<string, number>;
  /** How many questions each person in the lineup has won. */
  crowns: Record<string, number>;
  awards: Award[];
  /** How many questions written by the family are still to come. Not what they say. */
  writeIns: number;
  /** How many of those this device wrote. */
  myWriteIns: number;
};

export type Action =
  | { type: 'vote'; personId: string }
  | { type: 'write'; text: string }
  | { type: 'freshening' }
  | { type: 'freshened'; questions: string[] };
export type MasterAction = { type: 'skip' } | { type: 'count' } | { type: 'next' };

export const ROUND_CHOICES = [5, 8, 12];
export const SECOND_CHOICES = [20, 45, 90];
export const MIN_LINEUP = 3;
export const MAX_LINEUP = 12;
/** How many people a game picks for itself when the game master hasn't chosen. */
export const DEALT_LINEUP = 9;
export const MAX_WRITE_INS_EACH = 3;
export const DEFAULT_SETTINGS: Settings = { rounds: 8, seconds: 45, showVoters: true, lineup: [] };

/** How long the opening lasts before the first question. */
export const INTRO_MS = 4500;
/** Spare questions kept at the end of the deck for skipping. */
export const SPARES = 12;

// The reveal plays the same on every screen, timed from the moment the votes were counted.
/** "The votes are in": nothing is shown yet. */
export const DRUM_MS = 2400;
/** The votes land one at a time. */
export const COUNT_MS = 5000;
/** When the winner is crowned. */
export const CROWN_AT_MS = DRUM_MS + COUNT_MS + 500;
/** How long the reveal stays up before the next question arrives by itself. */
export const REVEAL_MS = 26 * 1000;

/**
 * The order the votes land in during the reveal: one for each person in turn, so the
 * winner isn't clear until the last few. Returns one entry per vote.
 */
export function landingOrder(result: RoundResult) {
  const order: { personId: string; voter: { id: string; name: string } | null; at: number }[] = [];
  const rows = [...result.tally].reverse();
  for (let pass = 0; order.length < result.votes; pass++)
    for (const row of rows) if (pass < row.count) order.push({ personId: row.personId, voter: row.voters[pass] || null, at: 0 });
  order.forEach((vote, i) => (vote.at = DRUM_MS + ((i + 1) / order.length) * COUNT_MS));
  return order;
}
