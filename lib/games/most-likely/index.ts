// The rules of Who's Most Likely To. The shared game base (lib/games/kit) keeps the
// players, the clock, pausing and the lobby, and calls these with the saved state.
//
// One promise runs through all of it: nobody's vote leaves the server before the reveal,
// and nothing the game master can do sees or changes a vote.

import { GameError } from '../kit/store';
import { Ctx, GameDefinition } from '../kit/types';
import { Person, UNNAMED } from '../types';
import { PROMPTS, cleanPrompt } from './prompts';
import {
  Award,
  CROWN_AT_MS,
  DEALT_LINEUP,
  DEFAULT_SETTINGS,
  INTRO_MS,
  MAX_LINEUP,
  MAX_WRITE_INS_EACH,
  MIN_LINEUP,
  Question,
  REVEAL_MS,
  ROUND_CHOICES,
  RoundResult,
  SECOND_CHOICES,
  SPARES,
  Settings,
  State,
  View,
} from './types';

type GameCtx = Ctx<Settings>;

/** How long after any vote the round stays open at least. */
const GRACE_MS = 12 * 1000;
/** How long to leave the winner on show before anyone goes back to a mini game. */
const CROWNED_MS = 4 * 1000;

const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function cleanSettings(raw: unknown, current: Settings = DEFAULT_SETTINGS): Settings {
  const sent = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  const lineup = Array.isArray(sent.lineup) ? sent.lineup : current.lineup;
  return {
    rounds: ROUND_CHOICES.includes(sent.rounds!) ? sent.rounds! : current.rounds,
    seconds: SECOND_CHOICES.includes(sent.seconds!) ? sent.seconds! : current.seconds,
    showVoters: typeof sent.showVoters === 'boolean' ? sent.showVoters : current.showVoters,
    lineup: lineup.filter((id, i) => typeof id === 'string' && id.length < 80 && lineup.indexOf(id) === i).slice(0, MAX_LINEUP),
  };
}

/** The most people a game keeps to draw from, so the saved game stays small however big the family is. */
const MAX_POOL = 40;

/** Everyone who can come up in this game: the game master's picks if enough of them still have photos, or a random crowd. */
function dealPool(people: Person[], chosen: string[]) {
  const picked = people.filter((p) => chosen.includes(p.id));
  return picked.length >= MIN_LINEUP ? picked.slice(0, MAX_LINEUP) : shuffle(people).slice(0, MAX_POOL);
}

/** Games saved before each question had its own lineup only have the one. */
const poolOf = (state: State) => (state.pool?.length ? state.pool : state.lineup);

/**
 * Who to vote on for one question: a fresh handful in a fresh order every time, so the
 * same faces aren't always in the same places. A lineup the game master picked keeps
 * all its people and only changes their order.
 */
function dealLineup(state: State) {
  const pool = poolOf(state);
  return shuffle(pool).slice(0, state.picked || !state.pool?.length ? MAX_LINEUP : DEALT_LINEUP);
}

function start(ctx: GameCtx): State {
  const settings = cleanSettings(ctx.settings);
  // Someone whose photo hasn't been given a name yet can't be voted for.
  const people = ctx.people.filter((p) => p.name && p.name !== UNNAMED);
  if (people.length < MIN_LINEUP) throw new GameError(`Add at least ${MIN_LINEUP} family photos with names first.`);
  const state: State = {
    phase: 'intro',
    rounds: settings.rounds,
    seconds: settings.seconds,
    showVoters: settings.showVoters,
    pool: dealPool(people, settings.lineup),
    picked: people.filter((p) => settings.lineup.includes(p.id)).length >= MIN_LINEUP,
    lineup: [],
    deck: shuffle(PROMPTS)
      .slice(0, settings.rounds + SPARES)
      .map((text) => ({ text, by: null })),
    round: 0,
    question: null,
    votes: {},
    askedAt: null,
    deadline: null,
    revealedAt: null,
    history: [],
  };
  // The first question waits a moment. In that time a phone asks the server to swap the deck
  // for questions this family hasn't had (see fresh.ts). If that never happens, these are used.
  state.phase = 'intro';
  state.deadline = ctx.now + INTRO_MS;
  return state;
}

function ask(state: State, ctx: GameCtx) {
  const question = state.deck.shift();
  if (!question) return finish(state);
  state.phase = 'ask';
  state.question = question;
  state.lineup = dealLineup(state);
  state.round += 1;
  state.votes = {};
  state.askedAt = ctx.now;
  state.deadline = ctx.now + state.seconds * 1000;
  state.revealedAt = null;
}

function finish(state: State) {
  state.phase = 'awards';
  state.question = null;
  state.votes = {};
  state.deadline = null;
  state.revealedAt = null;
}

function reveal(state: State, ctx: GameCtx) {
  const nameOf = (id: string) => ctx.players.find((p) => p.id === id)?.name || 'Someone';
  const place = (id: string) => state.lineup.findIndex((p) => p.id === id);
  const byPerson = new Map<string, string[]>();
  for (const [playerId, personId] of Object.entries(state.votes)) {
    if (place(personId) < 0) continue;
    byPerson.set(personId, [...(byPerson.get(personId) || []), playerId]);
  }
  const rows = Array.from(byPerson, ([personId, voters]) => ({ personId, voters }))
    .sort((a, b) => b.voters.length - a.voters.length || place(a.personId) - place(b.personId));
  const most = rows[0]?.voters.length || 0;
  const winners = rows.filter((row) => row.voters.length === most).map((row) => row.personId);
  state.history.push({
    round: state.round,
    question: { text: state.question!.text, by: state.question!.by },
    tally: rows.map((row) => ({
      personId: row.personId,
      count: row.voters.length,
      voters: state.showVoters ? row.voters.map((id) => ({ id, name: nameOf(id) })) : [],
    })),
    winners,
    agreed: rows.filter((row) => winners.includes(row.personId)).flatMap((row) => row.voters),
    votes: rows.reduce((sum, row) => sum + row.voters.length, 0),
  });
  state.phase = 'reveal';
  state.votes = {};
  state.revealedAt = ctx.now;
  state.deadline = ctx.now + REVEAL_MS;
}

function next(state: State, ctx: GameCtx) {
  if (state.round >= state.rounds) return finish(state);
  ask(state, ctx);
}

const voteCount = (state: State) => Object.keys(state.votes).length;

/** Counts the votes as soon as nobody who's here is still deciding. */
function revealIfEveryoneVoted(state: State, ctx: GameCtx) {
  if (state.phase !== 'ask' || !voteCount(state)) return;
  if (ctx.players.every((p) => !p.online || p.id in state.votes)) reveal(state, ctx);
}

function tick(state: State, ctx: GameCtx) {
  if (state.deadline === null || ctx.now < state.deadline) return;
  if (state.phase === 'reveal') return next(state, ctx);
  if (state.phase === 'intro') return ask(state, ctx);
  if (state.phase !== 'ask') return;
  if (voteCount(state)) return reveal(state, ctx);
  // Nobody has voted, so nobody is looking. Wait for a first vote rather than reveal nothing.
  state.deadline = null;
}

function act(state: State, playerId: string, action: any, ctx: GameCtx) {
  if (action?.type === 'vote') {
    if (state.phase !== 'ask') throw new GameError('The votes are already counted.');
    if (!state.lineup.some((p) => p.id === action.personId)) throw new GameError("That person isn't in this game.");
    state.votes[playerId] = action.personId;
    // Each vote keeps the round open a little longer, up to twice its length, so people
    // passing one phone around aren't cut off halfway. It also restarts a clock that ran
    // out while everyone was away.
    const latest = state.deadline === null ? ctx.now + GRACE_MS : (state.askedAt ?? ctx.now) + state.seconds * 2000;
    state.deadline = Math.min(latest, Math.max(state.deadline ?? 0, ctx.now + GRACE_MS));
    return revealIfEveryoneVoted(state, ctx);
  }

  // The two halves of swapping in fresh questions. Only the first ask of a game gets anywhere.
  if (action?.type === 'freshening') {
    if (state.phase !== 'intro' || state.fresh) throw new GameError('The questions are already chosen.');
    state.fresh = 'asking';
    return;
  }

  if (action?.type === 'freshened') {
    if (state.phase !== 'intro' || state.fresh !== 'asking') throw new GameError('The questions are already chosen.');
    const sent: unknown[] = Array.isArray(action.questions) ? action.questions : [];
    const texts = sent.map(cleanPrompt).filter((text, i, all) => text.length >= 3 && all.indexOf(text) === i);
    if (texts.length < state.rounds) throw new GameError("That isn't enough questions for a game.");
    state.deck = texts.slice(0, state.rounds + SPARES).map((text) => ({ text, by: null }));
    state.fresh = 'done';
    return;
  }

  if (action?.type === 'write') {
    if (state.phase === 'intro') throw new GameError('Wait for the first question.');
    if (state.phase === 'awards') throw new GameError('This game is over. Save it for the next one.');
    const text = cleanPrompt(action.text);
    if (text.length < 3) throw new GameError('Write a few more words.');
    const upcoming = state.deck.slice(0, Math.max(0, state.rounds - state.round));
    const same = (q: Question) => q.text.toLowerCase() === text.toLowerCase();
    if (upcoming.some(same) || (state.question && same(state.question))) throw new GameError('That one is already in the game.');
    if (upcoming.filter((q) => q.byId === playerId).length >= MAX_WRITE_INS_EACH)
      throw new GameError(`You have ${MAX_WRITE_INS_EACH} questions waiting already.`);
    // It takes the place of one of the game's own questions, so the game stays the same length.
    const open = upcoming.map((q, i) => (q.by === null ? i : -1)).filter((i) => i >= 0);
    if (!open.length) throw new GameError("There's no room left for more questions in this game.");
    const author = ctx.players.find((p) => p.id === playerId);
    state.deck[open[Math.floor(random() * open.length)]] = { text, by: author?.name || 'Someone', byId: playerId };
    return;
  }

  throw new GameError("That move isn't part of this game.");
}

/**
 * The game master's extras. All three are about pace: none can see a vote, change one, or
 * choose a winner. Skipping throws the ballots away uncounted.
 */
function master(state: State, action: any, ctx: GameCtx) {
  if (action?.type === 'skip') {
    if (state.phase !== 'ask') throw new GameError('Only a question that is still open can be skipped.');
    // The skipped round doesn't count, so the game is as long as it was set to be.
    if (state.deck.length <= state.rounds - state.round) throw new GameError('There are no spare questions left.');
    state.round -= 1;
    return ask(state, ctx);
  }
  if (action?.type === 'count') {
    if (state.phase !== 'ask') throw new GameError('The votes are already counted.');
    if (!voteCount(state)) throw new GameError('Nobody has voted yet.');
    return reveal(state, ctx);
  }
  if (action?.type === 'next') {
    if (state.phase !== 'reveal') throw new GameError("There's nothing to move on from yet.");
    return next(state, ctx);
  }
  throw new GameError("That isn't something the game master can do here.");
}

function playersChanged(state: State, ctx: GameCtx) {
  // A ballot from someone who has left the game doesn't count.
  for (const id of Object.keys(state.votes)) if (!ctx.players.some((p) => p.id === id)) delete state.votes[id];
  revealIfEveryoneVoted(state, ctx);
}

function countBy(history: RoundResult[], pick: (result: RoundResult) => string[]) {
  const counts: Record<string, number> = {};
  for (const result of history) for (const id of pick(result)) counts[id] = (counts[id] || 0) + 1;
  return counts;
}

function best(counts: Record<string, number>) {
  const most = Math.max(0, ...Object.values(counts));
  return { most, ids: Object.keys(counts).filter((id) => counts[id] === most) };
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** The prizes handed out at the end. */
function awardsOf(state: State, ctx: GameCtx): Award[] {
  const { history } = state;
  const lineup = poolOf(state);
  if (!history.length) return [];
  const awards: Award[] = [];
  const personName = (id: string) => lineup.find((p) => p.id === id)?.name || 'Someone';
  const playerName = (id: string) => ctx.players.find((p) => p.id === id)?.name;

  const crowned = best(countBy(history, (r) => r.winners));
  for (const id of crowned.ids.slice(0, 3))
    awards.push({
      title: 'Most likely to do anything',
      detail: `${personName(id)} won ${crowned.most} of ${history.length} ${history.length === 1 ? 'question' : 'questions'}`,
      personId: id,
    });

  const landslide = history.find((r) => r.votes > 2 && r.tally.length === 1);
  if (landslide)
    awards.push({
      title: 'No doubt about it',
      detail: `Everyone agreed ${personName(landslide.winners[0])} is most likely to ${landslide.question.text}`,
      personId: landslide.winners[0],
    });

  // The next two say how people voted, so they're only given when ballots are shown.
  const agreed = best(countBy(history, (r) => r.agreed));
  if (state.showVoters && agreed.most > 0)
    for (const id of agreed.ids.slice(0, 3)) {
      const name = playerName(id);
      if (name) awards.push({ title: 'Knows this family best', detail: `${name} voted with the room ${times(agreed.most)}`, playerId: id, playerName: name });
    }

  if (state.showVoters) {
    const alone = best(countBy(history, (r) => (r.votes > 2 ? r.tally.filter((t) => t.count === 1).map((t) => t.voters[0].id) : [])));
    if (alone.most > 1)
      for (const id of alone.ids.slice(0, 2)) {
        const name = playerName(id);
        if (name) awards.push({ title: 'Lone wolf', detail: `${name} was the only vote for someone ${times(alone.most)}`, playerId: id, playerName: name });
      }
  }
  return awards;
}

/** Everyone the screens need a face for: this question's lineup and whoever has got a vote so far. */
function castOf(state: State) {
  const seen = new Set(state.lineup.map((p) => p.id));
  const voted = new Set(state.history.flatMap((r) => r.tally.map((t) => t.personId)));
  return [...state.lineup, ...poolOf(state).filter((p) => voted.has(p.id) && !seen.has(p.id))];
}

function view(state: State, viewers: string[], ctx: GameCtx): View {
  const asking = state.phase === 'ask';
  const myVotes: Record<string, string> = {};
  if (asking) for (const id of viewers) if (state.votes[id]) myVotes[id] = state.votes[id];
  // With anonymous ballots, who agreed with the room is as secret as the votes: each
  // device only learns about its own players.
  const history = state.showVoters ? state.history : state.history.map((r) => ({ ...r, agreed: r.agreed.filter((id) => viewers.includes(id)) }));
  const writeIns = state.deck.slice(0, Math.max(0, state.rounds - state.round)).filter((q) => q.by !== null);
  return {
    phase: state.phase,
    round: state.round,
    rounds: state.rounds,
    seconds: state.seconds,
    showVoters: state.showVoters,
    lineup: state.lineup,
    people: castOf(state),
    question: state.question && { text: state.question.text, by: state.question.by },
    deadline: state.deadline,
    revealedAt: state.revealedAt,
    voted: asking ? Object.keys(state.votes) : [],
    myVotes,
    result: state.phase === 'reveal' ? history[history.length - 1] : null,
    history,
    scores: countBy(history, (r) => r.agreed),
    crowns: countBy(state.history, (r) => r.winners),
    awards: state.phase === 'awards' ? awardsOf(state, ctx) : [],
    writeIns: writeIns.length,
    myWriteIns: writeIns.filter((q) => viewers.includes(q.byId || '')).length,
  };
}

/**
 * For the family leaderboard: a point each time someone voted with the room, and a win for
 * whoever did that most. Being voted for scores nothing, so nobody can be voted to the top.
 */
function results(state: State, ctx: GameCtx) {
  const scores = countBy(state.history, (r) => r.agreed);
  const most = Math.max(0, ...Object.values(scores));
  return ctx.players.map((p) => ({ playerId: p.id, points: scores[p.id] || 0, won: most > 0 && scores[p.id] === most }));
}

/** When the winner has been crowned and everyone has had a look. */
const needsUntil = (state: State) =>
  state.phase === 'reveal' ? (state.revealedAt ?? 0) + CROWN_AT_MS + CROWNED_MS : state.phase === 'intro' ? state.deadline : null;

/** Everyone for the opening, then whoever hasn't voted, and then everyone until the winner has been crowned. */
function needs(state: State, ctx: GameCtx) {
  const everyone = ctx.players.map((p) => p.id);
  if (state.phase === 'ask') return everyone.filter((id) => !(id in state.votes));
  return ctx.now < (needsUntil(state) ?? 0) ? everyone : [];
}

const rules = {
  kind: 'most-likely',
  minPlayers: 2,
  maxPlayers: 40,
  defaultSettings: DEFAULT_SETTINGS,
  cleanSettings,
  start,
  act,
  due: (state: State) => state.deadline,
  tick,
  master,
  playersChanged,
  isOver: (state: State) => state.phase === 'awards',
  needs,
  needsUntil,
  results,
  view,
};

const mostLikely: GameDefinition<State, View, Settings> = rules;

export default mostLikely;
