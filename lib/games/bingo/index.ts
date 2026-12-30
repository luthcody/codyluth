// The rules of Family Bingo. Every card is a square of family faces. A caller pulls faces out
// one at a time; players stamp the ones on their card and shout when they finish a line or
// the whole card.
//
// The calling order is fixed when the round is dealt and never leaves the server, so the game
// master can hurry the caller along without having any say in who gets called.

import { GameError } from '../kit/store';
import { Ctx, GameDefinition } from '../kit/types';
import { Person } from '../types';

export type BingoSize = 3 | 4 | 5;
/** 'both' plays for a line first, then carries on to the whole card. */
export type BingoGoal = 'line' | 'full' | 'both';
export type BingoStage = 'line' | 'full';

export type BingoSettings = {
  size: BingoSize | 'auto';
  goal: BingoGoal;
  /** Milliseconds between faces. */
  speed: number;
  /** Stamps a face for anyone who hasn't by the time the next one is called, so nobody falls behind. */
  assist: boolean;
};

/** A card is a square of person ids, read left to right. null is the free middle square of a 5 by 5 card. */
type Card = { cells: (string | null)[]; marked: number[] };

export type BingoWinner = { playerId: string; stage: BingoStage; squares: number[] };

export type BingoState = {
  phase: 'play' | 'over';
  size: BingoSize;
  goal: BingoGoal;
  stage: BingoStage;
  speed: number;
  assist: boolean;
  /** Every face in this round, in the order it will be called. */
  order: Person[];
  /** How many of them have been called. */
  called: number;
  calledAt: number;
  /** When the next face comes out. Null once the tumbler is empty or the round is over. */
  nextAt: number | null;
  /** Set when someone shouts bingo: calling stops, and others have until closeAt to shout too. */
  hold: { closeAt: number } | null;
  /** While a line is being cheered, before play carries on to the whole card. */
  partyUntil: number | null;
  cards: Record<string, Card>;
  winners: BingoWinner[];
};

export type BingoAction = { type: 'mark'; square: number } | { type: 'bingo' };

export type BingoCardView = {
  playerId: string;
  cells: (Person | null)[];
  /** Squares that are stamped. */
  marked: number[];
  /** Squares whose face has been called and is waiting for a stamp. */
  ready: number[];
  /** How many more stamps this card needs to win. */
  need: number;
  /** A finished line or card that hasn't been shouted yet. */
  canShout: boolean;
  /** The squares that won, once this card has. */
  won: number[] | null;
};

export type BingoView = {
  phase: BingoState['phase'];
  size: BingoSize;
  goal: BingoGoal;
  stage: BingoStage;
  speed: number;
  assist: boolean;
  /** Everyone in this round, in an order that gives nothing away. */
  pool: Person[];
  /** Ids of the faces called so far, oldest first. */
  calls: string[];
  calledAt: number;
  nextAt: number | null;
  /** While this is set someone has shouted, and everyone else has until then. */
  closeAt: number | null;
  /** Set while a line is being cheered, before play carries on to the whole card. */
  partyUntil: number | null;
  /** This device's cards. Empty on a TV. */
  cards: BingoCardView[];
  /** How close everyone is, for the TV. */
  progress: { playerId: string; stamps: number; need: number }[];
  winners: (BingoWinner & { cells: (Person | null)[] })[];
};

export const MIN_POOL = 9;
export const LEAD_IN_MS = 5000; // "eyes down" before the first face
export const SHOUT_WINDOW_MS = 6000; // how long others have to shout after the first bingo
export const PARTY_MS = 7000; // the cheer for a line before calling carries on
export const SPEEDS = [5000, 8000, 12000];

const DEFAULTS: BingoSettings = { size: 'auto', goal: 'both', speed: 8000, assist: true };

// How many faces go in the tumbler. More than fit on a card, so cards differ and not every call
// is a hit, but few enough that a round stays short.
const TUMBLER: Record<BingoSize, number> = { 3: 16, 4: 28, 5: 40 };
const faceCount = (size: BingoSize) => (size === 5 ? 24 : size * size);

/** The card sizes a photo pool can fill. Bigger cards wait until there are faces to spare. */
export function sizesFor(pool: number): BingoSize[] {
  const sizes: BingoSize[] = [];
  if (pool >= MIN_POOL) sizes.push(3);
  if (pool >= 20) sizes.push(4);
  if (pool >= 30) sizes.push(5);
  return sizes;
}

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Every row, column and both diagonals, as lists of square numbers. */
export function linesOf(size: number) {
  const lines: number[][] = [];
  const range = Array.from({ length: size }, (_, i) => i);
  for (const r of range) lines.push(range.map((c) => r * size + c));
  for (const c of range) lines.push(range.map((r) => r * size + c));
  lines.push(range.map((i) => i * size + i));
  lines.push(range.map((i) => i * size + (size - 1 - i)));
  return lines;
}

/**
 * Deals one card that is as different as it can be from the ones already out. With a small
 * family two cards have to share most of their faces, so it tries many and keeps the one that
 * shares the fewest with its closest match, and never deals the same arrangement twice.
 */
export function dealCard(ids: string[], size: BingoSize, others: Card[]): Card {
  const count = faceCount(size);
  const taken = others.map((other) => other.cells.filter(Boolean));
  let best: string[] = [];
  let bestScore = Infinity;
  for (let attempt = 0; attempt < 30 && bestScore > 0; attempt++) {
    const faces = shuffle(ids).slice(0, count);
    let score = 0;
    for (const other of taken) {
      const shared = faces.filter((id) => other.includes(id)).length;
      const samePlace = faces.filter((id, i) => other[i] === id).length;
      // Sharing a face matters less than having it in the same square.
      score = Math.max(score, shared * 10 + samePlace * 3 + (samePlace === count ? 1000 : 0));
    }
    if (score < bestScore) [best, bestScore] = [faces, score];
  }
  const cells: (string | null)[] = [...best];
  if (size === 5) cells.splice(12, 0, null);
  return { cells, marked: [] };
}

/** Gives a card to anyone who doesn't have one, such as someone who walks in halfway through. */
function dealMissing(state: BingoState, ctx: Ctx) {
  const ids = state.order.map((person) => person.id);
  for (const player of ctx.players) {
    state.cards[player.id] ||= dealCard(ids, state.size, Object.values(state.cards));
  }
}

/** The squares that count as stamped: the player's own stamps, the free square, and any catch-up stamps. */
function stamped(state: BingoState, card: Card) {
  const caughtUp = new Set(state.assist ? state.order.slice(0, Math.max(0, state.called - 1)).map((p) => p.id) : []);
  return card.cells.flatMap((id, i) => (id === null || caughtUp.has(id) || card.marked.includes(i) ? [i] : []));
}

/** The squares that win this stage, or null if the card isn't there yet. */
function winningSquares(state: BingoState, squares: number[]) {
  if (state.stage === 'full') return squares.length === state.size * state.size ? squares : null;
  return linesOf(state.size).find((line) => line.every((i) => squares.includes(i))) || null;
}

/** How many more stamps a card needs to win this stage. */
function stampsNeeded(state: BingoState, squares: number[]) {
  if (state.stage === 'full') return state.size * state.size - squares.length;
  return Math.min(...linesOf(state.size).map((line) => line.filter((i) => !squares.includes(i)).length));
}

function callNext(state: BingoState, now: number) {
  if (state.called >= state.order.length) return;
  state.called += 1;
  state.calledAt = now;
  state.nextAt = state.called < state.order.length ? now + state.speed : null;
}

const cardOf = (state: BingoState, playerId: string) => {
  const card = state.cards[playerId];
  if (!card || state.phase !== 'play') throw new GameError("That card isn't in play.");
  return card;
};

/** One row of the family leaderboard: a point for a line, three for a whole card. */
export type BingoResult = { playerId: string; points: number; won: boolean };

const bingo: GameDefinition<BingoState, BingoView, BingoSettings> & { results(state: BingoState): BingoResult[] } = {
  kind: 'bingo',
  minPlayers: 1,
  defaultSettings: DEFAULTS,

  cleanSettings(raw, current) {
    const sent = (raw || {}) as Record<string, unknown>;
    return {
      size: sent.size === 'auto' || sent.size === 3 || sent.size === 4 || sent.size === 5 ? sent.size : current.size,
      goal: sent.goal === 'line' || sent.goal === 'full' || sent.goal === 'both' ? sent.goal : current.goal,
      speed: SPEEDS.includes(sent.speed as number) ? (sent.speed as number) : current.speed,
      assist: typeof sent.assist === 'boolean' ? sent.assist : current.assist,
    };
  },

  start(ctx) {
    const settings = { ...DEFAULTS, ...ctx.settings };
    const sizes = sizesFor(ctx.people.length);
    if (!sizes.length) throw new GameError(`Bingo needs at least ${MIN_POOL} family photos.`);
    const size = settings.size !== 'auto' && sizes.includes(settings.size) ? settings.size : sizes[sizes.length - 1];
    const state: BingoState = {
      phase: 'play',
      size,
      goal: settings.goal,
      stage: settings.goal === 'full' ? 'full' : 'line',
      speed: settings.speed,
      assist: settings.assist,
      order: shuffle(ctx.people).slice(0, TUMBLER[size]),
      called: 0,
      calledAt: ctx.now,
      nextAt: ctx.now + LEAD_IN_MS,
      hold: null,
      partyUntil: null,
      cards: {},
      winners: [],
    };
    dealMissing(state, ctx);
    return state;
  },

  playersChanged(state, ctx) {
    if (state.phase === 'play') dealMissing(state, ctx);
  },

  act(state, playerId, action: BingoAction, ctx) {
    const card = cardOf(state, playerId);
    if (action.type === 'mark') {
      const id = card.cells[action.square];
      if (!id || !state.order.slice(0, state.called).some((person) => person.id === id)) {
        throw new GameError("That face hasn't been called yet.");
      }
      if (!card.marked.includes(action.square)) card.marked.push(action.square);
    } else if (action.type === 'bingo') {
      if (state.winners.some((w) => w.playerId === playerId && w.stage === state.stage)) return;
      const squares = winningSquares(state, stamped(state, card));
      if (!squares) throw new GameError('Not quite bingo yet. Keep stamping!');
      state.winners.push({ playerId, stage: state.stage, squares });
      state.hold ||= { closeAt: ctx.now + SHOUT_WINDOW_MS };
    } else {
      throw new GameError("Bingo doesn't know that move.");
    }
  },

  due: (state) => (state.phase === 'over' ? null : state.hold ? state.hold.closeAt : state.nextAt),

  tick(state, ctx) {
    if (state.phase !== 'play') return;
    if (!state.hold) return callNext(state, ctx.now);
    // The window for shouting has closed.
    state.hold = null;
    if (state.stage === 'line' && state.goal === 'both') {
      state.stage = 'full';
      state.partyUntil = ctx.now + PARTY_MS;
      if (state.called < state.order.length) state.nextAt = state.partyUntil; // the caller waits out the cheering
    } else {
      state.phase = 'over';
      state.nextAt = null;
    }
  },

  /** "Next face now" brings the next call forward. It can't change which face that is. */
  master(state, action, ctx) {
    if (action?.type === 'next' && state.phase === 'play' && !state.hold) callNext(state, ctx.now);
  },

  isOver: (state) => state.phase === 'over',

  // Anyone with a face to stamp or a bingo to shout. Everyone while someone's bingo is cheered.
  needsUntil: (state) => state.partyUntil,
  needs(state, ctx) {
    if (state.phase !== 'play') return [];
    if (state.hold || (state.partyUntil !== null && ctx.now < state.partyUntil)) return Object.keys(state.cards);
    const called = new Set(state.order.slice(0, state.called).map((person) => person.id));
    return Object.keys(state.cards).filter((id) => {
      const card = state.cards[id];
      const marked = stamped(state, card);
      const won = state.winners.some((w) => w.playerId === id && w.stage === state.stage);
      return card.cells.some((face, i) => face && called.has(face) && !marked.includes(i)) || (!won && !!winningSquares(state, marked));
    });
  },

  /** For the leaderboards. Whoever won the last thing played for has won the game. */
  results(state) {
    return Object.keys(state.cards).map((playerId) => {
      const wins = state.winners.filter((w) => w.playerId === playerId);
      return {
        playerId,
        points: wins.reduce((sum, w) => sum + (w.stage === 'full' ? 3 : 1), 0),
        won: wins.some((w) => w.stage === state.stage),
      };
    });
  },

  view(state, viewers) {
    const byId = new Map(state.order.map((person) => [person.id, person]));
    const faces = (card: Card) => card.cells.map((id) => (id && byId.get(id)) || null);
    const calls = state.order.slice(0, state.called).map((person) => person.id);
    const wonBy = (playerId: string) =>
      state.winners.find((w) => w.playerId === playerId && w.stage === state.stage)?.squares || null;

    return {
      phase: state.phase,
      size: state.size,
      goal: state.goal,
      stage: state.stage,
      speed: state.speed,
      assist: state.assist,
      pool: [...state.order].sort((a, b) => (a.id < b.id ? -1 : 1)),
      calls,
      calledAt: state.calledAt,
      nextAt: state.hold ? null : state.nextAt,
      closeAt: state.hold?.closeAt ?? null,
      partyUntil: state.partyUntil,
      cards: viewers
        .filter((playerId) => state.cards[playerId])
        .map((playerId) => {
          const card = state.cards[playerId];
          const marked = stamped(state, card);
          const won = wonBy(playerId);
          return {
            playerId,
            cells: faces(card),
            marked,
            ready: card.cells.flatMap((id, i) => (id && calls.includes(id) && !marked.includes(i) ? [i] : [])),
            need: stampsNeeded(state, marked),
            canShout: state.phase === 'play' && !won && !!winningSquares(state, marked),
            won,
          };
        }),
      progress: Object.entries(state.cards).map(([playerId, card]) => {
        const marked = stamped(state, card);
        return { playerId, stamps: marked.length, need: stampsNeeded(state, marked) };
      }),
      winners: state.winners.map((winner) => ({ ...winner, cells: faces(state.cards[winner.playerId] || { cells: [] }) })),
    };
  },
};

export default bingo;
