// The rules of Dot Dot Dot, a fill-in-the-blank card game. Everyone holds a hand of answers, a
// prompt with a blank comes up, and a judge who changes every round picks the funniest answer.
// The shared game base (lib/games/kit) keeps the players, the clock, pausing and the lobby.
//
// Until the judge has chosen, nobody but the server knows whose card is whose.

import { randomHex } from '../cloudflare';
import { GameError } from '../kit/store';
import { Ctx, GameDefinition } from '../kit/types';
import { DECKS } from './cards';
import {
  DEFAULT_SETTINGS,
  Entry,
  HAND,
  INTRO_MS,
  JUDGE_MS,
  MAX_OWN,
  MAX_PLAYERS,
  MIN_PLAYERS,
  SECOND_CHOICES,
  Settings,
  State,
  TARGET_CHOICES,
  View,
  WRITE_IN_CHOICES,
  WIN_MS,
  allFlippedAt,
  blanksIn,
} from './types';

type GameCtx = Ctx<Settings>;

/** A card put down keeps the round open at least this long, so a shared phone can go round. */
const GRACE_MS = 25 * 1000;
/** How long to leave the winner up before anyone goes back to a mini game. */
const CHEER_MS = 5 * 1000;
/** If the server set off for cards and never came back, another phone may ask after this long. */
const FETCH_MS = 12 * 1000;

/** With write-ins at random, one in this many players without a blank card gets one each round. */
const BLANK_ODDS = 5;

const random = (below: number) => crypto.getRandomValues(new Uint32Array(1))[0] % below;

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Lobbies and games from before there were three choices have true or false. */
const writeInsOf = (value: unknown) => (value === true ? 'every' : WRITE_IN_CHOICES.find((choice) => choice === value));

function cleanSettings(raw: unknown, current: Settings = DEFAULT_SETTINGS): Settings {
  const sent = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  return {
    rating: sent.rating === 'g' || sent.rating === 'adult' ? sent.rating : current.rating,
    target: TARGET_CHOICES.includes(sent.target!) ? sent.target! : current.target,
    seconds: SECOND_CHOICES.includes(sent.seconds!) ? sent.seconds! : current.seconds,
    writeIns: writeInsOf(sent.writeIns) ?? writeInsOf(current.writeIns) ?? 'once',
    swaps: typeof sent.swaps === 'boolean' ? sent.swaps : (current.swaps ?? false),
  };
}

/** Every card in this game that must not turn up a second time yet. */
export const inPlay = (state: State) =>
  new Set([
    ...state.prompts,
    ...state.answers,
    ...Object.values(state.hands).flat(),
    ...state.entries.flatMap((entry) => entry.cards),
    ...state.log.map((dealt) => dealt.text),
    ...(state.prompt ? [state.prompt] : []),
  ]);

/** The next card. If the server never got through with fresh ones, it's one of the game's own at random. */
function draw(state: State, kind: 'prompt' | 'answer') {
  const pile = kind === 'prompt' ? state.prompts : state.answers;
  let text = pile.shift();
  if (!text) {
    const used = inPlay(state);
    const deck = DECKS[state.rating][kind];
    const free = deck.filter((card) => !used.has(card));
    text = free.length ? free[random(free.length)] : deck[random(deck.length)];
  }
  state.log.push({ kind, text, played: kind === 'prompt' });
  return text;
}

function fillHand(state: State, playerId: string) {
  const hand = (state.hands[playerId] ||= []);
  while (hand.length < HAND) hand.push(draw(state, 'answer'));
}

function start(ctx: GameCtx): State {
  const settings = cleanSettings(ctx.settings);
  return {
    phase: 'intro',
    ...settings,
    round: 0,
    judge: null,
    queue: [],
    prompt: null,
    prompts: [],
    answers: [],
    hands: {},
    wrote: [],
    blanks: [],
    blanksRound: 0,
    swapped: [],
    entries: [],
    winner: null,
    scores: {},
    history: [],
    startedAt: ctx.now,
    // The first deal waits a moment, while a phone asks the server for cards the family hasn't had.
    deadline: ctx.now + INTRO_MS,
    log: [],
    key: randomHex(12),
    fetching: null,
  };
}

/**
 * The first in line who is here, who then goes to the back. Somebody whose phone is asleep at that
 * moment keeps their place, so they judge as soon as they're back. Latecomers join at the back.
 */
function nextJudge(state: State, ctx: GameCtx) {
  const ids = ctx.players.map((p) => p.id);
  const at = state.judge ? ids.indexOf(state.judge) + 1 : random(ids.length || 1);
  const line = [...new Set([...(state.queue ?? []), ...ids.slice(at), ...ids.slice(0, at)])].filter((id) => ids.includes(id));
  const judge = line.find((id) => ctx.players.some((p) => p.id === id && p.online)) ?? line[0] ?? null;
  state.queue = line.filter((id) => id !== judge);
  if (judge) state.queue.push(judge);
  return judge;
}

/** A blank card is an extra, on top of a full hand, and is kept until it's used. A round dealt again hands out no more. */
function handOutBlanks(state: State, ctx: GameCtx) {
  if (state.writeIns !== 'random' || state.round <= state.blanksRound) return;
  state.blanksRound = state.round;
  for (const { id } of ctx.players) if (!state.blanks.includes(id) && random(BLANK_ODDS) === 0) state.blanks.push(id);
}

function deal(state: State, ctx: GameCtx, judge = nextJudge(state, ctx)) {
  state.phase = 'play';
  state.round += 1;
  state.judge = judge;
  state.entries = [];
  state.winner = null;
  for (const player of ctx.players) fillHand(state, player.id);
  handOutBlanks(state, ctx);
  state.prompt = draw(state, 'prompt');
  state.startedAt = ctx.now;
  state.deadline = ctx.now + state.seconds * 1000;
}

/** Calls the round off: everyone gets their cards back, and it doesn't count. */
function redeal(state: State, ctx: GameCtx, judge?: string) {
  for (const entry of state.entries) {
    if (!state.hands[entry.by]) continue;
    if (entry.own) {
      state.wrote = state.wrote.filter((id) => id !== entry.by);
      if (state.writeIns === 'random') state.blanks.push(entry.by);
    }
    else state.hands[entry.by].push(...entry.cards);
  }
  state.round -= 1;
  deal(state, ctx, judge);
}

function judging(state: State, ctx: GameCtx) {
  state.phase = 'judge';
  state.entries = shuffle(state.entries);
  for (const entry of state.entries) if (!entry.own) for (const text of entry.cards) state.log.push({ kind: 'answer', text, played: true });
  state.startedAt = ctx.now;
  state.deadline = ctx.now + allFlippedAt(state.entries.length) + JUDGE_MS;
}

function moveOn(state: State, ctx: GameCtx) {
  if (!Object.values(state.scores).some((score) => score >= state.target)) return deal(state, ctx);
  state.phase = 'over';
  state.deadline = null;
}

const hasPlayed = (state: State, id: string) => state.entries.some((entry) => entry.by === id);

function judgeIfAllIn(state: State, ctx: GameCtx) {
  if (state.phase !== 'play' || !state.entries.length) return;
  if (ctx.players.every((p) => p.id === state.judge || !p.online || hasPlayed(state, p.id))) judging(state, ctx);
}

function tick(state: State, ctx: GameCtx) {
  if (state.deadline === null || ctx.now < state.deadline) return;
  if (state.phase === 'intro') return deal(state, ctx);
  if (state.phase === 'win') return moveOn(state, ctx);
  // A judge who has wandered off costs the round, not somebody the point.
  if (state.phase === 'judge') return deal(state, ctx);
  if (state.phase !== 'play') return;
  if (state.entries.length) return judging(state, ctx);
  // Nobody has played, so nobody is looking. Wait for a first card rather than race through the deck.
  state.deadline = null;
}

function mayWrite(state: State, id: string) {
  const when = writeInsOf(state.writeIns);
  return when === 'every' || (when === 'random' ? state.blanks.includes(id) : !state.wrote.includes(id));
}

const maySwap = (state: State, id: string) => !!state.swaps && !(state.swapped ?? []).includes(id);

const cleanOwn = (raw: unknown) => (typeof raw === 'string' ? raw.replace(/\s+/g, ' ').replace(/_{2,}/g, '_').trim().slice(0, MAX_OWN).replace(/\.+$/, '').trim() : '');

function play(state: State, playerId: string, action: any, ctx: GameCtx) {
  if (state.phase !== 'play') throw new GameError('The cards are already down.');
  if (playerId === state.judge) throw new GameError("You're judging this round.");
  if (hasPlayed(state, playerId)) throw new GameError('Your card is already down.');
  const need = blanksIn(state.prompt!);
  const hand = state.hands[playerId] || [];
  let entry: Entry;
  if ('own' in action) {
    if (need > 1 && (writeInsOf(state.writeIns) ?? 'once') === 'once') throw new GameError('Save your own card for a prompt with one blank.');
    if (!mayWrite(state, playerId)) throw new GameError(state.writeIns === 'random' ? "You don't have a blank card." : 'You have already used your own card this game.');
    const written = (Array.isArray(action.own) ? action.own : [action.own]).map(cleanOwn);
    if (written.length !== need || !written.every(Boolean)) throw new GameError(need > 1 ? `Write ${need} answers.` : 'Write something first.');
    if (!state.wrote.includes(playerId)) state.wrote.push(playerId);
    if (state.writeIns === 'random') state.blanks = state.blanks.filter((id) => id !== playerId);
    entry = { id: randomHex(6), by: playerId, cards: written, own: true };
  } else {
    const cards: unknown[] = Array.isArray(action.cards) ? action.cards : [];
    if (cards.length !== need || new Set(cards).size !== need) throw new GameError(need > 1 ? `Pick ${need} cards.` : 'Pick a card.');
    if (!cards.every((card) => typeof card === 'string' && hand.includes(card))) throw new GameError("That card isn't in your hand.");
    state.hands[playerId] = hand.filter((card) => !cards.includes(card));
    entry = { id: randomHex(6), by: playerId, cards: cards as string[] };
  }
  state.entries.push(entry);
  // Up to twice the round's length, and it restarts a clock that ran out while everyone was away.
  const latest = state.deadline === null ? ctx.now + GRACE_MS : state.startedAt + state.seconds * 2000;
  state.deadline = Math.max(state.deadline ?? 0, Math.min(latest, ctx.now + GRACE_MS));
  judgeIfAllIn(state, ctx);
}

/** Trades a whole hand for new cards. The old ones count as dealt, so they won't be back for a long while. */
function swap(state: State, playerId: string, ctx: GameCtx) {
  if (!state.swaps) throw new GameError("This game doesn't allow replacing your cards.");
  if (!maySwap(state, playerId)) throw new GameError('You have already replaced your cards this game.');
  if (state.phase !== 'play') throw new GameError('Wait for the next round to replace your cards.');
  if (playerId === state.judge) throw new GameError("You're judging this round.");
  if (hasPlayed(state, playerId)) throw new GameError('Your card is already down.');
  (state.swapped ||= []).push(playerId);
  // Drawn while the old hand still counts as in play, so none of it comes straight back.
  state.hands[playerId] = Array.from({ length: HAND }, () => draw(state, 'answer'));
  // Time to read the new ones.
  if (state.deadline !== null) state.deadline = Math.max(state.deadline, Math.min(state.startedAt + state.seconds * 2000, ctx.now + GRACE_MS));
}

function pick(state: State, playerId: string, entryId: unknown, ctx: GameCtx) {
  if (state.phase !== 'judge') throw new GameError("There's nothing to judge yet.");
  if (playerId !== state.judge) throw new GameError('Only the judge can choose.');
  // A second's grace, for a phone whose clock is a little ahead.
  if (ctx.now < state.startedAt + allFlippedAt(state.entries.length) - 1000) throw new GameError('Wait until every card has been turned over.');
  const entry = state.entries.find((e) => e.id === entryId);
  if (!entry) throw new GameError("That card isn't on the table.");
  state.phase = 'win';
  state.winner = entry.id;
  state.scores[entry.by] = (state.scores[entry.by] || 0) + 1;
  state.history.push({
    prompt: state.prompt!,
    cards: entry.cards,
    by: entry.by,
    byName: ctx.players.find((p) => p.id === entry.by)?.name || 'Someone',
  });
  state.startedAt = ctx.now;
  state.deadline = ctx.now + WIN_MS;
}

/**
 * How many cards to fetch: enough for the opening hands, then for about four rounds ahead, and for
 * everyone who may still replace their hand to do it at once. A pile that ran dry would be dealt from
 * the built-in cards, without regard for what the group has had lately.
 */
export function shortage(state: State, players: number) {
  const opening = state.phase === 'intro' && !state.answers.length;
  const swaps = state.swaps ? Math.max(0, players - (state.swapped ?? []).length) * HAND : 0;
  const answers = players * 4 + HAND * 2 + swaps + (opening ? players * HAND : 0);
  return {
    prompt: state.prompts.length < 3 ? 8 - state.prompts.length : 0,
    answer: opening || state.answers.length < players * 2 + HAND + swaps ? Math.max(0, answers - state.answers.length) : 0,
  };
}

function wants(state: State, ctx: GameCtx) {
  if (state.fetching !== null && ctx.now < state.fetching + FETCH_MS) return false;
  if (state.phase === 'over') return state.log.length > 0;
  const short = shortage(state, ctx.players.length);
  return state.log.length > 0 || short.prompt > 0 || short.answer > 0;
}

function act(state: State, playerId: string, action: any, ctx: GameCtx) {
  switch (action?.type) {
    case 'play':
      return play(state, playerId, action, ctx);
    case 'swap':
      return swap(state, playerId, ctx);
    case 'pick':
      return pick(state, playerId, action.entry, ctx);
    // The two halves of fetching cards (fresh.ts). Only the server knows the key.
    case 'fetching':
    case 'fetched': {
      if (action.key !== state.key) throw new GameError("That move isn't part of this game.", 403);
      if (action.type === 'fetching') {
        if (!wants(state, ctx)) throw new GameError('The cards are already on their way.');
        state.fetching = ctx.now;
        return;
      }
      state.fetching = null;
      state.log.splice(0, action.logged);
      const used = inPlay(state);
      state.prompts.push(...action.prompts.filter((text: string) => !used.has(text)));
      state.answers.push(...action.answers.filter((text: string) => !used.has(text)));
      return;
    }
    default:
      throw new GameError("That move isn't part of this game.");
  }
}

/** The game master's extras are about pace: none of them gives anybody a point. */
function master(state: State, action: any, ctx: GameCtx) {
  if (action?.type === 'skip') {
    if (state.phase === 'intro' || state.phase === 'judge') return deal(state, ctx);
    if (state.phase === 'win') return moveOn(state, ctx);
    if (state.phase === 'play') return state.entries.length ? judging(state, ctx) : deal(state, ctx);
  }
  if (action?.type === 'reprompt') {
    if (state.phase !== 'play') throw new GameError('Only a card that is still being answered can be swapped.');
    return redeal(state, ctx, state.judge ?? undefined);
  }
  throw new GameError("That isn't something the game master can do here.");
}

function playersChanged(state: State, ctx: GameCtx) {
  const here = new Set(ctx.players.map((p) => p.id));
  for (const id of Object.keys(state.hands)) if (!here.has(id)) delete state.hands[id];
  if (state.phase === 'intro' || state.phase === 'over' || !here.size) return;
  for (const player of ctx.players) if (!state.hands[player.id]) fillHand(state, player.id);
  if (state.phase === 'win') return;
  state.entries = state.entries.filter((entry) => here.has(entry.by));
  if (!here.has(state.judge!)) {
    state.judge = null;
    return redeal(state, ctx);
  }
  if (state.phase === 'judge' && !state.entries.length) return redeal(state, ctx, state.judge ?? undefined);
  judgeIfAllIn(state, ctx);
}

function view(state: State, viewers: string[], ctx: GameCtx): View {
  const shown = state.phase === 'judge' || state.phase === 'win';
  const known = state.phase === 'win';
  return {
    phase: state.phase,
    rating: state.rating,
    target: state.target,
    seconds: state.seconds,
    writeIns: writeInsOf(state.writeIns) ?? 'once',
    swaps: !!state.swaps,
    round: state.round,
    judge: state.judge,
    prompt: state.phase === 'over' ? null : state.prompt,
    startedAt: state.startedAt,
    deadline: state.deadline,
    played: state.phase === 'play' ? state.entries.map((entry) => entry.by) : [],
    entries: shown ? state.entries.map(({ id, cards, by }) => ({ id, cards, by: known ? by : null })) : [],
    winner: state.winner,
    scores: state.scores,
    history: state.phase === 'over' ? state.history : [],
    mine: viewers.map((id) => ({
      id,
      hand: state.hands[id] || [],
      canWrite: mayWrite(state, id),
      canSwap: maySwap(state, id),
      played: state.entries.find((entry) => entry.by === id)?.cards ?? null,
    })),
    wants: wants(state, ctx),
  };
}

function results(state: State, ctx: GameCtx) {
  const most = Math.max(0, ...Object.values(state.scores));
  return ctx.players.map((p) => ({ playerId: p.id, points: state.scores[p.id] || 0, won: most > 0 && state.scores[p.id] === most }));
}

const needsUntil = (state: State) => {
  if (state.phase === 'win') return state.startedAt + CHEER_MS;
  if (state.phase === 'judge') return state.startedAt + allFlippedAt(state.entries.length);
  return state.phase === 'intro' ? state.deadline : null;
};

/** Whoever still has a card to play, then everyone while the cards are turned over, then the judge. */
function needs(state: State, ctx: GameCtx) {
  const everyone = ctx.players.map((p) => p.id);
  if (state.phase === 'play') return everyone.filter((id) => id !== state.judge && !hasPlayed(state, id));
  if (ctx.now < (needsUntil(state) ?? 0)) return everyone;
  return state.phase === 'judge' && state.judge ? [state.judge] : [];
}

const blanks: GameDefinition<State, View, Settings> = {
  kind: 'blanks',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  defaultSettings: DEFAULT_SETTINGS,
  cleanSettings,
  start,
  act,
  due: (state) => state.deadline,
  tick,
  master,
  playersChanged,
  isOver: (state) => state.phase === 'over',
  results,
  needs,
  needsUntil,
  view,
};

export default blanks;
