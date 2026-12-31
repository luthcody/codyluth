/** Who a game is for. The two decks never mix, and neither do the records of what has been dealt. */
export type Rating = 'g' | 'adult';

/** When players may write an answer instead of playing a card: once each, when a blank card happens to turn up, or always. */
export type WriteIns = 'once' | 'random' | 'every';

/** What the game master can set in the lobby. */
export type Settings = {
  rating: Rating;
  /** Points to win. */
  target: number;
  /** How long everyone gets to choose a card. */
  seconds: number;
  writeIns: WriteIns;
  /** Once a game, everyone may trade their whole hand for new cards. */
  swaps: boolean;
};

export type Phase = 'intro' | 'play' | 'judge' | 'win' | 'over';

/** What one player put down. `id` is random, so it doesn't say whose it is. */
export type Entry = { id: string; by: string; cards: string[]; /** Written by the player rather than dealt. */ own?: boolean };

/** A round that somebody won. */
export type Won = { prompt: string; cards: string[]; by: string; byName: string };

/** Something the record of dealt cards should know about (see fresh.ts). */
export type Dealt = { kind: 'prompt' | 'answer'; text: string; /** On the table for everyone, rather than only in a hand. */ played: boolean };

/** Everything saved for one game. Plain JSON, and it never leaves the server. */
export type State = {
  phase: Phase;
  rating: Rating;
  target: number;
  seconds: number;
  writeIns: WriteIns;
  swaps: boolean;
  round: number;
  judge: string | null;
  /** Whose turn it is to judge, next first. */
  queue: string[];
  prompt: string | null;
  /** Cards still to be dealt. The server tops these up with ones the family hasn't had. */
  prompts: string[];
  answers: string[];
  hands: Record<string, string[]>;
  /** Players who have used the one card they may write themselves. */
  wrote: string[];
  /** With `random`: players holding a blank card, and the last round any were handed out. */
  blanks: string[];
  blanksRound: number;
  /** Players who have replaced their hand. */
  swapped: string[];
  entries: Entry[];
  winner: string | null;
  scores: Record<string, number>;
  history: Won[];
  /** On the game clock: when this phase began, and when it ends by itself. Null while waiting for a first card. */
  startedAt: number;
  deadline: number | null;
  /** Cards dealt or played that haven't been written down yet. */
  log: Dealt[];
  /** Known only to the server, so a phone can't deal itself cards. */
  key: string;
  /** When the server last set off to fetch cards, or null if it isn't. */
  fetching: number | null;
};

/** What one device, or the TV, is allowed to see. */
export type View = {
  phase: Phase;
  rating: Rating;
  target: number;
  seconds: number;
  writeIns: WriteIns;
  swaps: boolean;
  round: number;
  judge: string | null;
  prompt: string | null;
  startedAt: number;
  deadline: number | null;
  /** Players who have put a card down this round. */
  played: string[];
  /** The cards on the table, in the order they're turned over. Only while judging and after, and `by` only after. */
  entries: { id: string; cards: string[]; by: string | null }[];
  /** The id of the winning entry. */
  winner: string | null;
  scores: Record<string, number>;
  history: Won[];
  /** This device's own players and their hands. Empty for the TV. */
  mine: { id: string; hand: string[]; canWrite: boolean; canSwap: boolean; played: string[] | null }[];
  /** The game would like someone's phone to ask for more cards. */
  wants: boolean;
};

export const TARGET_CHOICES = [3, 5, 7];
export const SECOND_CHOICES = [45, 75, 120];
export const DEFAULT_SETTINGS: Settings = { rating: 'g', target: 5, seconds: 75, writeIns: 'once', swaps: false };

export const WRITE_IN_CHOICES: WriteIns[] = ['once', 'random', 'every'];

export const HAND = 7;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 16;
export const MAX_OWN = 70;

export const INTRO_MS = 4500;
/** The cards are turned over one at a time. Every screen works out where it's up to from the same clock. */
export const FLIP_FIRST_MS = 1500;
export const FLIP_MS = 3500;
export const JUDGE_MS = 90 * 1000;
export const WIN_MS = 10 * 1000;

/** How many cards have been turned over, `elapsed` ms into judging. */
export const flipped = (elapsed: number, count: number) =>
  Math.max(0, Math.min(count, Math.floor((elapsed - FLIP_FIRST_MS) / FLIP_MS) + 1));
/** When the last one has been over long enough to read. */
export const allFlippedAt = (count: number) => FLIP_FIRST_MS + FLIP_MS * Math.max(0, count - 1) + 1000;

export const BLANK = '___';

/** How many cards a prompt takes. A question without a blank takes one, as its answer. */
export const blanksIn = (prompt: string) => Math.max(1, prompt.split(BLANK).length - 1);

export type Piece = { text: string } | { blank: number; card: string | null };

/** A prompt cut into its words and its blanks, with whichever cards are filled in so far. */
export function pieces(prompt: string, cards: string[] = []): Piece[] {
  const parts = prompt.split(BLANK);
  const card = (i: number, before: string) => {
    if (!cards[i]) return null;
    // At the start of a sentence, or inside quotes that start one, it gets a capital letter.
    return /(^|[.?!]\s|^["“])$/.test(before) || (i === 0 && !before) ? cards[i].charAt(0).toUpperCase() + cards[i].slice(1) : cards[i];
  };
  if (parts.length === 1) return [{ text: `${prompt} ` }, { blank: 0, card: card(0, '') }];
  const result: Piece[] = [];
  parts.forEach((text, i) => {
    if (text) result.push({ text });
    if (i < parts.length - 1) result.push({ blank: i, card: card(i, text) });
  });
  return result;
}

/** The whole sentence, for reading aloud and for screen readers. */
export const sentence = (prompt: string, cards: string[] = []) =>
  pieces(prompt, cards)
    .map((piece) => ('text' in piece ? piece.text : (piece.card ?? 'blank')))
    .join('');
