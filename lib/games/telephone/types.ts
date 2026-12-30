// Drawing Telephone. Everyone starts a chain by writing something. The chains then move
// one person along, again and again: draw what you were given, then the next person says
// what they think the drawing is, then the next draws that. At the end every chain is
// played back, and then everyone votes for the best drawings of the whole game.

export type Settings = {
  /** Seconds each person gets for a step, counted from when they look at it. */
  seconds: number;
  /** The most steps a chain can have. The game uses fewer when there are fewer players. */
  steps: number;
};

export const SECOND_OPTIONS = [20, 30, 45, 60];
export const STEP_OPTIONS = [3, 5, 7];
export const DEFAULT_SETTINGS: Settings = { seconds: 20, steps: 5 };

export type EntryKind = 'text' | 'draw';

/** One step of a chain: something written, or a drawing (kept in its own table under `sheet`). */
export type Entry = {
  by: string;
  /** Kept in case they leave before the end. */
  byName: string;
  kind: EntryKind;
  text: string | null;
  sheet: string | null;
  /** True when the game wrote it, because the player ran out of time. */
  auto: boolean;
  /** For a drawing: how many people picked it as one of the best. */
  votes: number;
  /** 1, 2 or 3 if it finished among the best drawings of the game. */
  rank?: number;
};

export type Chain = {
  owner: string;
  ownerName: string;
  entries: Entry[];
  /** True when the last guess matches what was first written. */
  survived: boolean;
};

export type TaskKind = 'write' | 'draw' | 'guess';

/** What one player has to do in the current step. */
export type Task = {
  chain: number;
  kind: TaskKind;
  /** The secret that lets this player's phone save a drawing, and the name it is saved under. */
  pen: string | null;
  sheet: string | null;
  /** Ideas to pick from when writing. */
  ideas: string[];
  /** Game clock when they looked at it. Their time runs from then. */
  opened: number | null;
  deadline: number | null;
  /** If they haven't even looked by this time, the game stops waiting for them. */
  limit: number;
  done: boolean;
};

/** play: everyone is writing, drawing or guessing. show: the chains are played back. vote: everyone picks the best drawings. done: the scores. */
export type TelephonePhase = 'play' | 'show' | 'vote' | 'done';

/** reveal: the chain's steps appear one by one. result: how it began and where it ended up. */
export type ShowStage = 'reveal' | 'result';

export type Show = {
  chain: number;
  /** How many of the chain's steps are showing. */
  shown: number;
  stage: ShowStage;
  until: number;
};

/** The vote at the end, on every drawing of the game. */
export type Vote = {
  until: number;
  /** The drawings each player picked, by sheet. */
  picks: Record<string, string[]>;
  /** Players who have said they're finished choosing. */
  done: string[];
};

/** A drawing in the vote or on the podium, with what its artist was told to draw. */
export type Drawing = { sheet: string; by: string; byName: string; prompt: string | null; votes: number; rank: number | null };

/** Everything the server knows. Only view() decides what leaves it. */
export type State = {
  phase: TelephonePhase;
  /** The players in the order the chains travel. */
  order: string[];
  names: Record<string, string>;
  seconds: number;
  steps: number;
  /** The step being played, from 0. */
  step: number;
  stepStart: number;
  chains: Chain[];
  tasks: Record<string, Task>;
  /** pen -> sheet for the drawings of this step. The upload route reads this straight from the database. */
  pens: Record<string, string>;
  /** Players who didn't look at their last step. They get less waiting next time. */
  idle: string[];
  show: Show | null;
  vote: Vote | null;
  points: Record<string, number>;
  usedIdeas: string[];
};

export type Status = 'waiting' | 'working' | 'done';

/** A task as its own player's device sees it. What they were handed stays hidden until they look. */
export type MyTask = {
  kind: TaskKind;
  opened: boolean;
  deadline: number | null;
  done: boolean;
  pen: string | null;
  ideas: string[];
  /** What to draw, or the drawing to guess, and who it came from. */
  text: string | null;
  sheet: string | null;
  from: string | null;
};

export type View = {
  phase: TelephonePhase;
  order: string[];
  seconds: number;
  steps: number;
  step: number;
  /** What most people are doing this step. */
  doing: TaskKind;
  status: Record<string, Status>;
  /** Only for the players on the asking device. */
  tasks: Record<string, MyTask>;
  show: {
    chain: number;
    /** Which chain this is of how many, for "2 of 5". */
    n: number;
    of: number;
    ownerName: string;
    entries: Entry[];
    /** How many steps the chain has in all, including the ones not shown yet. */
    length: number;
    stage: ShowStage;
    until: number;
    survived: boolean;
  } | null;
  vote: {
    until: number;
    /** Every drawing of the game. Votes stay hidden until the count. */
    drawings: Drawing[];
    /** How many drawings each person may pick. */
    most: number;
    /** What the players on this device have picked so far. */
    myPicks: Record<string, string[]>;
    /** Everyone who has finished voting. */
    done: string[];
  } | null;
  /** The best drawings, once the game is over: first, second and third place (ties share a place). */
  top: Drawing[];
  /** Every chain, once the game is over. */
  chains: Chain[];
  points: Record<string, number>;
  winners: string[];
};

export const GRACE_MS = 6 * 1000; // for a phone to send what was made when time ran out
export const IDLE_LIMIT_MS = 15 * 1000;
export const TEXT_MS = 5 * 1000;
export const DRAWING_MS = 9 * 1000;
export const VOTE_MS = 45 * 1000;
export const RESULT_MS = 6 * 1000;
export const MAX_TEXT = 60;
/** Points for the artists of the first, second and third most picked drawings. */
export const RANK_POINTS = [300, 200, 100];
export const MAX_PICKS = 3;
export const SURVIVED_POINTS = 50;

/** How long the game waits for someone who hasn't looked yet. People sharing a phone take turns. */
export const lookLimit = (seconds: number) => 45 * 1000 + seconds * 3000;
