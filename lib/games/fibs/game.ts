import { GameError } from '../kit/store';
import { Ctx, KitPlayer } from '../kit/types';
import { QUESTIONS, Question, askAbout, questionById } from './questions';

/**
 * Family Fibs: the rules, with nothing about phones, databases or screens.
 *
 * Everyone first answers one question about themselves, truthfully and in secret. Then each
 * round puts one of those questions to the room: everyone but its subject writes a fake
 * answer, the fakes are mixed with the real one, and everyone votes for what they think is true.
 *
 * Between the writing and the voting there is a short `sort` phase. In it the server may ask a
 * small language model which answers mean the same thing (see sort.ts), so that "dancing" and
 * "she dances" become one answer. The rules never wait on it: when the time is up they carry on
 * with only the answers that match letter for letter.
 *
 * `FibsState` holds every secret, so it must stay on the server. `viewFibs` is the only thing
 * that may be sent to a phone or a TV.
 */

type FibsPlayer = { id: string; name: string; away: boolean };

export type FibsSettings = { rounds: number | null };
export type FibsContext = Ctx<FibsSettings>;

export type FibsPhase = 'confess' | 'fib' | 'sort' | 'vote' | 'reveal' | 'over';

type Truth = { questionId: string; text: string };

type Option = {
  id: string;
  text: string;
  truth: boolean;
  /** Who wrote it. Empty for the truth, and for a spare fib from the game. */
  by: string[];
};

export type FibsState = {
  phase: FibsPhase;
  /** How many rounds have started. */
  round: number;
  /** The most rounds to play, or null for one each. */
  maxRounds: number | null;
  players: FibsPlayer[];
  /** The questions each player may choose from. No two players are offered the same one. */
  offers: Record<string, string[]>;
  /** Every question each player has been shown, so asking for different ones brings new ones. */
  shown?: Record<string, string[]>;
  /** While the answers are being sorted: a secret only the server knows, and whether it has started. */
  sort?: { key: string; asked: boolean } | null;
  truths: Record<string, Truth>;
  /** Everyone who has been the subject, in order. The last one is the current subject. */
  subjects: string[];
  fibs: Record<string, string>;
  options: Option[];
  votes: Record<string, string>;
  scores: Record<string, number>;
  /** Points won in the round being revealed. */
  gains: Record<string, number>;
  stats: Record<string, { fooled: number; found: number }>;
  startedAt: number;
  deadline: number | null;
};

export type FibsAction =
  | { type: 'confess'; questionId: string; text: string }
  | { type: 'swap' }
  | { type: 'fib'; text: string }
  | { type: 'vote'; optionId: string }
  /** From the server's own sorting, never from a phone: see sort.ts. */
  | { type: 'sorting' }
  | { type: 'sorted'; key: string; groups: number[][] };

/** What the game master can do: stop waiting and move on. It never changes anyone's answers. */
export type FibsMasterAction = { type: 'skip' };

export const MIN_PLAYERS = 3;
export const MAX_ROUNDS = 12;
export const MAX_ANSWER = 60;
export const OFFERED = 3;
const MIN_FIBS = 3; // spare fibs top a round up to this many
export const POINTS = { found: 1000, fooled: 500, unbelievable: 250 };

const SECOND = 1000;
export const CONFESS_MS = 150 * SECOND;
// Long enough for a phone to go round a few people. A round ends early once everyone is done.
export const FIB_MS = 120 * SECOND;
// The longest the game waits to hear which answers mean the same. It usually takes a second or two.
export const SORT_MS = 9 * SECOND;
export const VOTE_MS = 75 * SECOND;

// ---- the reveal, which the server times and the screens act out

export type RevealOption = { id: string; text: string; truth: boolean; by: string[]; voters: string[] };

export type RevealStep =
  | { kind: 'intro'; at: number; length: number }
  | { kind: 'option'; at: number; length: number; id: string; stampAt: number }
  | { kind: 'scores'; at: number; length: number };

/**
 * When each part of the reveal happens, in milliseconds from its start. Answers nobody chose
 * go by quickly; the truth comes last and takes its time.
 */
export function revealTimeline(options: RevealOption[], last = false): { steps: RevealStep[]; length: number } {
  const steps: RevealStep[] = [];
  let at = 0;
  const add = (step: any, length: number) => {
    steps.push({ ...step, at, length });
    at += length;
  };
  add({ kind: 'intro' }, 2600);
  for (const option of options) {
    if (!option.truth && !option.voters.length) continue; // shown together with the truth
    const suspense = 1500 + Math.min(option.voters.length, 6) * 450 + (option.truth ? 1400 : 0);
    add({ kind: 'option', id: option.id, stampAt: suspense }, suspense + 3200);
  }
  add({ kind: 'scores' }, last ? 5000 : 9000);
  return { steps, length: at };
}

// ---- small helpers

const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Everything is shown in capitals without a full stop, so spelling habits don't give the author away. */
const display = (text: string) => text.replace(/[.!\s]+$/, '').toUpperCase();

/** For telling whether two answers are really the same one. */
export const essence = (text: string) =>
  text
    .toLowerCase()
    .replace(/^(a|an|the|my|his|her|their)\s+/, '')
    .replace(/[^a-z0-9]/g, '');

/** A number from 0 up to, but not including, 1. Tests swap this for a predictable one. */
export const dice = { roll: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 };

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(dice.roll() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const newId = () => Array.from({ length: 10 }, () => Math.floor(dice.roll() * 16).toString(16)).join('');

const subjectOf = (state: FibsState) => (state.phase === 'confess' ? null : state.subjects[state.subjects.length - 1] ?? null);
const here = (state: FibsState) => state.players.filter((p) => !p.away);
const others = (state: FibsState) => here(state).filter((p) => p.id !== subjectOf(state));
const roundsPlanned = (state: FibsState) => {
  const able = state.players.filter((p) => state.truths[p.id]).length;
  return Math.min(state.maxRounds ?? MAX_ROUNDS, MAX_ROUNDS, Math.max(able, state.round));
};

/**
 * Picks questions for a player that nobody else in the game has: not answered, and not sitting
 * among anyone else's choices. `keep` holds on to choices they already have.
 */
function offer(state: FibsState, playerId: string, keep: string[] = []) {
  const answered = new Set(Object.values(state.truths).map((t) => t.questionId));
  const elsewhere = new Set(
    Object.entries(state.offers).flatMap(([id, ids]) => (id === playerId || state.truths[id] ? [] : ids)),
  );
  const seen = new Set((state.shown ??= {})[playerId] || []);
  // Fresh ones first. With a very big family the questions run short, and then the ones this
  // player has already passed over come back before anything another player might still pick.
  const rank = (q: Question) => (answered.has(q.id) ? 3 : elsewhere.has(q.id) ? 2 : seen.has(q.id) ? 1 : 0);
  const fresh = shuffle(QUESTIONS.filter((q) => !keep.includes(q.id)))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, OFFERED - keep.length)
    .map((q) => q.id);
  state.offers[playerId] = [...keep, ...fresh];
  state.shown[playerId] = [...seen, ...fresh];
}

/** Takes a question that has just been answered out of everyone else's choices. */
function withdraw(state: FibsState, questionId: string, answeredBy: string) {
  for (const [playerId, ids] of Object.entries(state.offers)) {
    if (playerId === answeredBy || state.truths[playerId] || !ids.includes(questionId)) continue;
    offer(
      state,
      playerId,
      ids.filter((id) => id !== questionId),
    );
  }
}

// ---- starting and keeping up with who is playing

export const cleanFibsSettings = (raw: any): FibsSettings => ({
  rounds: Number.isFinite(raw?.rounds) && raw.rounds > 0 ? Math.min(MAX_ROUNDS, Math.floor(raw.rounds)) : null,
});

export function startFibs(ctx: FibsContext): FibsState {
  if (ctx.players.length < MIN_PLAYERS) throw new GameError(`Family Fibs needs at least ${MIN_PLAYERS} players.`);
  const state: FibsState = {
    phase: 'confess',
    round: 0,
    maxRounds: cleanFibsSettings(ctx.settings).rounds,
    players: [],
    offers: {},
    truths: {},
    subjects: [],
    fibs: {},
    options: [],
    votes: {},
    scores: {},
    gains: {},
    stats: {},
    startedAt: ctx.now,
    deadline: ctx.now + CONFESS_MS,
  };
  fibsPlayersChanged(state, ctx);
  return state;
}

/** Keeps up with people joining, leaving, and coming and going. */
export function fibsPlayersChanged(state: FibsState, ctx: FibsContext) {
  state.players = ctx.players.map(({ id, name, online }) => ({ id, name, away: !online }));
  for (const player of state.players) {
    if (!state.offers[player.id]) offer(state, player.id);
    state.scores[player.id] ??= 0;
    state.stats[player.id] ??= { fooled: 0, found: 0 };
  }
  // Someone leaving can be all the game was waiting for.
  settle(state, ctx);
}

// ---- moving through a round

function begin(state: FibsState, phase: FibsPhase, ctx: FibsContext, length: number | null) {
  state.phase = phase;
  state.startedAt = ctx.now;
  state.deadline = length === null ? null : ctx.now + length;
}

function startRound(state: FibsState, ctx: FibsContext) {
  const waiting = state.players.filter((p) => state.truths[p.id] && !state.subjects.includes(p.id));
  // People who are here go first, in case the others come back.
  const next = shuffle(waiting).sort((a, b) => Number(!!a.away) - Number(!!b.away))[0];
  if (!next || state.round >= (state.maxRounds ?? MAX_ROUNDS)) return begin(state, 'over', ctx, null);
  state.subjects.push(next.id);
  state.round += 1;
  state.fibs = {};
  state.options = [];
  state.votes = {};
  state.gains = {};
  begin(state, 'fib', ctx, FIB_MS);
}

/** The answers that are really different, going by their letters alone: the truth first, then each fib. */
function distinct(state: FibsState) {
  const truth = state.truths[subjectOf(state)!];
  const answers: { text: string; truth: boolean; by: string[] }[] = [{ text: truth.text, truth: true, by: [] }];
  for (const [playerId, text] of Object.entries(state.fibs)) {
    const twin = answers.find((a) => essence(a.text) === essence(text));
    if (twin) twin.by.push(playerId);
    else answers.push({ text, truth: false, by: [playerId] });
  }
  return answers;
}

/** What sort.ts asks about: the question and the different answers, in an order `sorted` understands. */
export function fibsToSort(state: FibsState) {
  if (state.phase !== 'sort' || !state.sort) return null;
  const question = questionById(state.truths[subjectOf(state)!].questionId);
  return {
    key: state.sort.key,
    // Without the name: who the family is stays at home.
    question: question ? askAbout(question, 'this person') : '',
    answers: distinct(state).map((a) => a.text),
  };
}

function startSort(state: FibsState, ctx: FibsContext) {
  // With one answer or none there is nothing to compare.
  if (distinct(state).length < 2) return startVote(state, ctx, []);
  state.sort = { key: newId() + newId(), asked: false };
  begin(state, 'sort', ctx, SORT_MS);
}

/**
 * Builds the list to vote on. `groups` says which of the `distinct` answers mean the same thing,
 * by their place in that list; each group becomes one answer, with everyone who wrote it.
 */
function startVote(state: FibsState, ctx: FibsContext, groups: number[][]) {
  const subject = subjectOf(state)!;
  const truth = state.truths[subject];
  const answers = distinct(state);
  // Each answer starts out on its own, and joins the first answer of any group it is in.
  const leader = answers.map((_, i) => i);
  for (const group of cleanGroups(groups, answers.length)) {
    const first = Math.min(...group);
    for (const i of group) leader[i] = first;
  }
  const made: Option[] = [];
  const options: Option[] = [];
  answers.forEach((answer, i) => {
    if (leader[i] === i) {
      made[i] = { id: newId(), text: display(answer.text), truth: answer.truth, by: [...answer.by] };
      options.push(made[i]);
    } else if (!made[leader[i]].truth) {
      made[leader[i]].by.push(...answer.by);
    }
    // A fib that means the same as the truth can't be told apart from it, so it scores nothing.
  });
  const same = (text: string) => options.find((o) => essence(o.text) === essence(text));
  const spares = shuffle(questionById(truth.questionId)?.decoys || []);
  while (options.length < MIN_FIBS + 1 && spares.length) {
    const spare = spares.pop()!;
    if (!same(spare)) options.push({ id: newId(), text: display(spare), truth: false, by: [] });
  }
  state.options = shuffle(options);
  state.sort = null;
  begin(state, 'vote', ctx, VOTE_MS);
}

/** Checks groups that came from outside: whole numbers, each a real answer, none used twice. */
function cleanGroups(raw: unknown, count: number): number[][] {
  if (!Array.isArray(raw)) return [];
  const used = new Set<number>();
  const groups: number[][] = [];
  for (const group of raw.slice(0, count)) {
    if (!Array.isArray(group)) continue;
    const members = Array.from(new Set(group)).filter((i): i is number => Number.isInteger(i) && i >= 0 && i < count && !used.has(i));
    if (members.length < 2) continue;
    members.forEach((i) => used.add(i));
    groups.push(members);
  }
  return groups;
}

function startReveal(state: FibsState, ctx: FibsContext) {
  const subject = subjectOf(state)!;
  const gains: Record<string, number> = {};
  const give = (playerId: string, points: number) => {
    if (!state.players.some((p) => p.id === playerId)) return; // they have left the game
    gains[playerId] = (gains[playerId] || 0) + points;
    state.scores[playerId] += points;
  };
  for (const [voter, optionId] of Object.entries(state.votes)) {
    const option = state.options.find((o) => o.id === optionId);
    if (!option) continue;
    if (option.truth) {
      give(voter, POINTS.found);
      if (state.stats[voter]) state.stats[voter].found += 1;
      continue;
    }
    give(subject, POINTS.unbelievable);
    for (const author of option.by) {
      give(author, POINTS.fooled);
      if (state.stats[author]) state.stats[author].fooled += 1;
    }
  }
  state.gains = gains;
  const last = roundsPlanned(state) <= state.round;
  begin(state, 'reveal', ctx, revealTimeline(revealOptions(state), last).length);
}

/** The answers in the order they are revealed: least believed first, the truth last. */
function revealOptions(state: FibsState): RevealOption[] {
  const votersOf = (id: string) => Object.keys(state.votes).filter((voter) => state.votes[voter] === id);
  return state.options
    .map((o) => ({ ...o, voters: votersOf(o.id) }))
    .sort((a, b) => Number(a.truth) - Number(b.truth) || a.voters.length - b.voters.length);
}

/**
 * Moves the game on when it has what it's waiting for, or has run out of time.
 * Returns true if anything changed.
 */
function settle(state: FibsState, ctx: FibsContext, force = false): boolean {
  const late = force || (state.deadline !== null && ctx.now >= state.deadline);
  const everyone = (done: Record<string, unknown>, among: FibsPlayer[]) => among.length > 0 && among.every((p) => p.id in done);

  switch (state.phase) {
    case 'confess': {
      const ready = Object.keys(state.truths).filter((id) => state.players.some((p) => p.id === id)).length;
      if (!(everyone(state.truths, here(state)) || (late && ready > 0))) {
        // Nobody has answered yet, so keep waiting.
        if (late && state.deadline !== null) state.deadline = ctx.now + 30 * SECOND;
        return false;
      }
      startRound(state, ctx);
      return true;
    }
    case 'fib':
      if (!(late || everyone(state.fibs, others(state)))) return false;
      startSort(state, ctx);
      return true;
    case 'sort':
      // Nobody answered in time, so only answers that match letter for letter are joined.
      if (!late) return false;
      startVote(state, ctx, []);
      return true;
    case 'vote':
      if (!(late || everyone(state.votes, others(state)))) return false;
      startReveal(state, ctx);
      return true;
    case 'reveal':
      if (!late) return false;
      startRound(state, ctx);
      return true;
    default:
      return false;
  }
}

/** For the family leaderboard: everyone's points, and who came first (ties share the win). */
export function fibsResults(state: FibsState) {
  const best = Math.max(0, ...state.players.map((p) => state.scores[p.id] || 0));
  return state.players.map((p) => {
    const points = state.scores[p.id] || 0;
    return { playerId: p.id, points, won: best > 0 && points === best };
  });
}

/** Whoever still owes an answer, a fib or a vote. Everyone for the reveal, until only the scores are left. */
export function fibsNeeds(state: FibsState, ctx: FibsContext): string[] {
  const done: Record<string, unknown> | null = { confess: state.truths, fib: state.fibs, sort: {}, vote: state.votes, reveal: null, over: null }[state.phase];
  if (done) return state.players.filter((p) => p.id !== subjectOf(state) && !(p.id in done)).map((p) => p.id);
  return ctx.now < (fibsNeedsUntil(state) ?? 0) ? state.players.map((p) => p.id) : [];
}

/** When a reveal has got to the scores and everyone has had a look. */
export function fibsNeedsUntil(state: FibsState) {
  if (state.phase !== 'reveal') return null;
  const { steps } = revealTimeline(revealOptions(state), roundsPlanned(state) <= state.round);
  return state.startedAt + steps[steps.length - 1].at + 3 * SECOND;
}

export const fibsDue = (state: FibsState) => state.deadline;

/** Called by the kit once the deadline has passed, or when someone comes or goes. */
export function tickFibs(state: FibsState, ctx: FibsContext) {
  refresh(state, ctx);
  settle(state, ctx);
}

/** Who is around changes without anyone joining or leaving, so take it from every call. */
function refresh(state: FibsState, ctx: FibsContext) {
  const online = new Map(ctx.players.map((p) => [p.id, p.online]));
  for (const player of state.players) player.away = online.get(player.id) === false;
}

export function masterFibs(state: FibsState, action: FibsMasterAction, ctx: FibsContext) {
  if (action?.type !== 'skip') throw new GameError('Unknown action.', 400);
  if (state.phase === 'over') throw new GameError('The game is over.');
  if (state.phase === 'confess' && !Object.keys(state.truths).length) {
    throw new GameError('Somebody has to answer a question first.');
  }
  refresh(state, ctx);
  settle(state, ctx, true);
}

export function applyFibs(state: FibsState, playerId: string, action: FibsAction, ctx: FibsContext) {
  refresh(state, ctx);
  const me = state.players.find((p) => p.id === playerId);
  if (!me) throw new GameError('Join the game first.', 403);
  const subject = subjectOf(state);
  const requirePhase = (phase: FibsPhase) => {
    if (state.phase !== phase) throw new GameError('The game has already moved on.');
  };

  switch (action?.type) {
    // Late arrivals can still answer, and get a round of their own later on.
    case 'confess': {
      if (state.phase === 'over') throw new GameError('The game has already moved on.');
      if (state.truths[me.id] && state.phase !== 'confess') throw new GameError("You've already answered.");
      if (!state.offers[me.id]?.includes(action.questionId)) throw new GameError('Pick one of your questions.', 400);
      const text = clean(action.text, MAX_ANSWER);
      if (!essence(text)) throw new GameError('Type your answer first.', 400);
      state.truths[me.id] = { questionId: action.questionId, text };
      withdraw(state, action.questionId, me.id);
      break;
    }

    case 'swap':
      if (state.truths[me.id]) throw new GameError("You've already answered.");
      offer(state, me.id);
      break;

    case 'fib': {
      requirePhase('fib');
      if (me.id === subject) throw new GameError("This one is about you, so you can't fib.");
      const text = clean(action.text, MAX_ANSWER);
      if (!essence(text)) throw new GameError('Type your fib first.', 400);
      if (essence(text) === essence(state.truths[subject!].text)) {
        throw new GameError("That's suspiciously close to the truth. Fib harder!");
      }
      state.fibs[me.id] = text;
      break;
    }

    case 'vote': {
      requirePhase('vote');
      if (me.id === subject) throw new GameError("This one is about you, so you can't vote.");
      const option = state.options.find((o) => o.id === action.optionId);
      if (!option) throw new GameError("That answer isn't on the list.", 400);
      if (option.by.includes(me.id)) throw new GameError("That's your own fib.");
      state.votes[me.id] = option.id;
      break;
    }

    // The two halves of sorting the answers. Phones can't do the second: they never see the key.
    case 'sorting':
      requirePhase('sort');
      if (!state.sort || state.sort.asked) throw new GameError('The answers are already being sorted.');
      state.sort.asked = true;
      return;

    case 'sorted':
      requirePhase('sort');
      if (!state.sort || typeof action.key !== 'string' || action.key !== state.sort.key) {
        throw new GameError("That isn't yours to do.", 403);
      }
      startVote(state, ctx, action.groups);
      return;

    default:
      throw new GameError('Unknown action.', 400);
  }
  settle(state, ctx);
}

// ---- what each screen is allowed to know

export type FibsView = {
  phase: FibsPhase;
  round: number;
  rounds: number;
  startedAt: number;
  deadline: number | null;
  players: {
    id: string;
    name: string;
    away: boolean;
    score: number;
    /** They've done what this part of the game needs from them. */
    done: boolean;
  }[];
  subject: string | null;
  question: string | null;
  /** The answers to vote on, mixed up, with nothing to say which is which. */
  options: { id: string; text: string }[] | null;
  /** Everything about the round, once voting has closed. */
  reveal: { options: RevealOption[]; gains: Record<string, number>; last: boolean } | null;
  /** Each player on this device, and what only they may see. Empty for a TV. */
  mine: {
    id: string;
    name: string;
    subject: boolean;
    offers: { id: string; you: string }[];
    truth: { question: string; text: string } | null;
    fib: string | null;
    /** Their own fib in the list, which they can't vote for. */
    ownOption: string | null;
    vote: string | null;
  }[];
  awards: { fibber: { id: string; count: number } | null; hound: { id: string; count: number } | null } | null;
};

/** `viewers` are the players on the device asking. Leave it empty for a TV or anyone just watching. */
export function viewFibs(state: FibsState, viewers: string[]): FibsView {
  const subject = subjectOf(state);
  const subjectPlayer = state.players.find((p) => p.id === subject);
  const truth = subject ? state.truths[subject] : null;
  const question = truth && questionById(truth.questionId);
  const voting = state.phase === 'vote' || state.phase === 'reveal';
  const doneBy: Record<FibsPhase, (id: string) => boolean> = {
    confess: (id) => id in state.truths,
    fib: (id) => id === subject || id in state.fibs,
    sort: () => true,
    vote: (id) => id === subject || id in state.votes,
    reveal: () => true,
    over: () => true,
  };

  const best = (key: 'fooled' | 'found') => {
    const top = state.players
      .map((p) => ({ id: p.id, count: state.stats[p.id]?.[key] || 0 }))
      .sort((a, b) => b.count - a.count)[0];
    return top && top.count > 0 ? top : null;
  };

  return {
    phase: state.phase,
    round: state.round,
    rounds: roundsPlanned(state),
    startedAt: state.startedAt,
    deadline: state.deadline,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      away: !!p.away,
      score: state.scores[p.id] || 0,
      done: doneBy[state.phase](p.id),
    })),
    subject,
    question: question && state.phase !== 'over' ? askAbout(question, subjectPlayer?.name || 'them') : null,
    options: voting ? state.options.map(({ id, text }) => ({ id, text })) : null,
    reveal:
      state.phase === 'reveal'
        ? { options: revealOptions(state), gains: state.gains, last: roundsPlanned(state) <= state.round }
        : null,
    mine: state.players
      .filter((p) => viewers.includes(p.id))
      .map((p) => {
        const own = state.truths[p.id];
        return {
          id: p.id,
          name: p.name,
          subject: p.id === subject,
          offers: own ? [] : (state.offers[p.id] || []).map((id) => ({ id, you: questionById(id)?.you || '' })),
          truth: own ? { question: questionById(own.questionId)?.you || '', text: own.text } : null,
          fib: state.phase === 'fib' ? state.fibs[p.id] ?? null : null,
          ownOption: voting ? state.options.find((o) => o.by.includes(p.id))?.id ?? null : null,
          vote: voting ? state.votes[p.id] ?? null : null,
        };
      }),
    awards: state.phase === 'over' ? { fibber: best('fooled'), hound: best('found') } : null,
  };
}
