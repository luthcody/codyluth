// The rules of Sketch and Guess. Two teams take turns: one person draws a secret word on
// their phone, and their team types guesses. If time runs out, the other team gets one
// guess each to steal it. Nothing here touches the database or the real clock.

import { Ctx, GameDefinition, KitPlayer } from '../kit/types';
import { GameError } from '../kit/store';
import {
  Choice,
  DEFAULT_SETTINGS,
  MAX_SOLO_TURNS,
  MAX_GUESS_LENGTH,
  Outcome,
  PICK_MS,
  REVEAL_MS,
  Round,
  SECOND_OPTIONS,
  STEAL_MS,
  Settings,
  State,
  TEAMS,
  TEAM_PLAYERS,
  TURN_OPTIONS,
  Team,
  View,
  otherTeam,
} from './types';
import { Stars, WORDS, judge } from './words';

type C = Ctx<Settings>;

const GUESS_GAP_MS = 600;
const MAX_GUESSES = 40;

/** Tests swap this for a fixed sequence. */
export const chance = { random: () => Math.random() };

const shuffle = <T>(items: T[]) => {
  const mixed = [...items];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(chance.random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
};

const secret = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const present = (state: State, ctx: C, team: Team) => ctx.players.filter((player) => state.teams[player.id] === team);
const nameOf = (ctx: C, id: string | null) => ctx.players.find((player) => player.id === id)?.name || 'Someone';

function cleanSettings(raw: unknown, current: Settings = DEFAULT_SETTINGS): Settings {
  const sent = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  return {
    mode: sent.mode === 'teams' || sent.mode === 'solo' ? sent.mode : current.mode || 'teams',
    turns: TURN_OPTIONS.includes(sent.turns as number) ? (sent.turns as number) : current.turns,
    seconds: SECOND_OPTIONS.includes(sent.seconds as number) ? (sent.seconds as number) : current.seconds,
    words: sent.words === 'easy' || sent.words === 'mixed' || sent.words === 'hard' ? sent.words : current.words,
  };
}

/** Puts anyone without a team on the smaller one. */
function seatEveryone(state: State, ctx: C) {
  if (state.mode === 'solo') return;
  for (const player of ctx.players) {
    if (state.teams[player.id]) continue;
    const [blue, red] = TEAMS.map((team) => present(state, ctx, team).length);
    state.teams[player.id] = blue <= red ? 'blue' : 'red';
  }
}

function start(ctx: C): State {
  const settings = cleanSettings(ctx.settings);
  const solo = settings.mode === 'solo';
  if (!solo && ctx.players.length < TEAM_PLAYERS) {
    throw new GameError('Teams need at least four people. With two or three, choose "Everyone for themselves".');
  }
  const state: State = {
    mode: settings.mode,
    phase: 'teams',
    teams: {},
    points: {},
    drew: {},
    scores: { blue: 0, red: 0 },
    n: 0,
    total: solo ? Math.min(MAX_SOLO_TURNS, settings.turns * ctx.players.length) : settings.turns * 2,
    turn: chance.random() < 0.5 ? 'blue' : 'red',
    drawer: null,
    choices: [],
    rerolls: 0,
    word: null,
    stars: 1,
    pen: null,
    sheet: null,
    deadline: null,
    drawStart: 0,
    drawFor: settings.seconds * 1000,
    guesses: [],
    lastGuess: {},
    stole: [],
    result: null,
    history: [],
    used: [],
  };
  if (solo) {
    // No teams to sort out, so the first person is handed the pencil straight away.
    nextTurn(state, ctx);
  } else {
    shuffle(ctx.players).forEach((player, i) => (state.teams[player.id] = TEAMS[i % 2]));
  }
  return state;
}

/** Three words the drawer hasn't seen this game: one of each difficulty unless the family chose otherwise. */
function deal(state: State, ctx: C): Choice[] {
  const kind = cleanSettings(ctx.settings).words;
  const tiers: Stars[] = kind === 'easy' ? [1, 1, 1] : kind === 'hard' ? [2, 3, 3] : [1, 2, 3];
  const choices: Choice[] = [];
  for (const stars of tiers) {
    const taken = [...state.used, ...choices.map((choice) => choice.word)];
    let fresh = WORDS[stars].filter((word) => !taken.includes(word));
    if (!fresh.length) fresh = WORDS[stars].filter((word) => !choices.some((choice) => choice.word === word));
    choices.push({ word: fresh[Math.floor(chance.random() * fresh.length)], stars });
  }
  // Remember them all, so asking for new words never brings one of these back.
  state.used.push(...choices.map((choice) => choice.word));
  return choices;
}

/** The teammate who has drawn least, in the order they joined. People who are here go first. */
function nextDrawer(state: State, ctx: C, team: Team, not?: string | null) {
  const team_ = (state.mode === 'solo' ? ctx.players : present(state, ctx, team)).filter((player) => player.id !== not);
  const pool = team_.some((player) => player.online) ? team_.filter((player) => player.online) : team_;
  return pool.reduce<KitPlayer | null>(
    (best, player) => (!best || (state.drew[player.id] || 0) < (state.drew[best.id] || 0) ? player : best),
    null,
  );
}

function clearTurn(state: State) {
  state.choices = [];
  state.word = null;
  state.pen = null;
  state.sheet = null;
  state.guesses = [];
  state.lastGuess = {};
  state.stole = [];
  state.result = null;
}

/** Hands the pencil to someone on `team`, or to the other team if nobody is there. */
function beginPick(state: State, ctx: C, team: Team, not?: string | null) {
  clearTurn(state);
  let drawer = nextDrawer(state, ctx, team, not);
  if (!drawer) {
    team = otherTeam(team);
    drawer = nextDrawer(state, ctx, team, not);
  }
  if (!drawer) throw new GameError('Nobody is here to draw.');
  state.turn = team;
  state.drawer = drawer.id;
  state.choices = deal(state, ctx);
  state.rerolls = 1;
  state.phase = 'pick';
  state.deadline = ctx.now + PICK_MS;
}

function nextTurn(state: State, ctx: C) {
  if (state.n >= state.total) {
    clearTurn(state);
    state.phase = 'done';
    state.drawer = null;
    state.deadline = null;
    return;
  }
  state.n += 1;
  beginPick(state, ctx, state.n === 1 ? state.turn : otherTeam(state.turn));
}

function beginDraw(state: State, ctx: C, choice: Choice) {
  state.word = choice.word;
  state.stars = choice.stars;
  state.choices = [];
  state.pen = secret(12);
  state.sheet = secret(10);
  state.phase = 'draw';
  state.drawFor = cleanSettings(ctx.settings).seconds * 1000;
  state.drawStart = ctx.now;
  state.deadline = ctx.now + state.drawFor;
  if (state.drawer) state.drew[state.drawer] = (state.drew[state.drawer] || 0) + 1;
}

function finish(state: State, ctx: C, outcome: Outcome, by: string | null = null) {
  const scorer = outcome === 'guessed' ? state.turn : outcome === 'stolen' ? otherTeam(state.turn) : null;
  const left = Math.max(0, (state.deadline || 0) - ctx.now) / state.drawFor;
  const points = outcome === 'guessed' ? state.stars * 100 + Math.round(left * 100) : outcome === 'stolen' ? state.stars * 50 : 0;
  const solo = state.mode === 'solo';
  // With no teams, the artist earns half as much for a drawing someone could read.
  const drawerPoints = solo && outcome === 'guessed' ? Math.round(points / 2) : 0;
  if (solo) {
    if (by) state.points[by] = (state.points[by] || 0) + points;
    if (state.drawer && drawerPoints) state.points[state.drawer] = (state.points[state.drawer] || 0) + drawerPoints;
  } else if (scorer) state.scores[scorer] += points;
  const round: Round = {
    n: state.n,
    team: state.turn,
    drawer: state.drawer || '',
    drawerName: nameOf(ctx, state.drawer),
    word: state.word || '',
    stars: state.stars,
    sheet: state.sheet || '',
    outcome,
    by,
    byName: by ? nameOf(ctx, by) : null,
    scorer: solo ? null : scorer,
    points,
    drawerPoints,
  };
  state.result = round;
  state.history.push(round);
  state.pen = null;
  state.phase = 'reveal';
  state.deadline = ctx.now + REVEAL_MS;
}

/** Players on the other team who are here and still have their steal guess. */
const stealers = (state: State, ctx: C) =>
  present(state, ctx, otherTeam(state.turn)).filter((player) => player.online && !state.stole.includes(player.id));

function beginSteal(state: State, ctx: C) {
  state.pen = null;
  // Stealing is a team thing. Without teams everyone was already guessing.
  if (state.mode === 'solo' || !stealers(state, ctx).length) return finish(state, ctx, 'missed');
  state.phase = 'steal';
  state.deadline = ctx.now + STEAL_MS;
}

function guess(state: State, playerId: string, raw: unknown, ctx: C) {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, MAX_GUESS_LENGTH) : '';
  if (!text) throw new GameError('Type a guess first.');
  const team = state.teams[playerId];
  const steal = state.phase === 'steal';
  if (playerId === state.drawer) throw new GameError("You're drawing, so no guessing.");
  if (!steal && state.mode !== 'solo' && team !== state.turn) throw new GameError("It's the other team's turn to guess.");
  if (steal && team === state.turn) throw new GameError('The other team is trying to steal it.');
  if (steal && state.stole.includes(playerId)) throw new GameError("You've used your one guess.");
  if (ctx.now - (state.lastGuess[playerId] ?? -Infinity) < GUESS_GAP_MS) throw new GameError('Slow down a little.');
  state.lastGuess[playerId] = ctx.now;

  const verdict = judge(text, state.word || '');
  state.guesses = [...state.guesses, { by: playerId, text, verdict, steal }].slice(-MAX_GUESSES);
  if (steal) state.stole.push(playerId);
  if (verdict === 'right') return finish(state, ctx, steal ? 'stolen' : 'guessed', playerId);
  if (steal && !stealers(state, ctx).length) finish(state, ctx, 'missed');
}

function act(state: State, playerId: string, action: any, ctx: C) {
  const type = action?.type;
  const mustDraw = () => {
    if (playerId !== state.drawer) throw new GameError("That's for the person drawing.");
  };

  if (type === 'team' && state.mode !== 'solo' && (state.phase === 'teams' || state.phase === 'pick' || state.phase === 'reveal')) {
    // Between drawings too, so people who share a phone can get onto the same team.
    if (action.team !== 'blue' && action.team !== 'red') throw new GameError('Pick blue or red.');
    if (playerId === state.drawer && state.phase === 'pick') throw new GameError("You're about to draw. Switch after your turn.");
    state.teams[playerId] = action.team;
  } else if (type === 'go' && state.phase === 'teams') {
    seatEveryone(state, ctx);
    if (TEAMS.some((team) => present(state, ctx, team).length < 2)) throw new GameError('Each team needs at least two people.');
    nextTurn(state, ctx);
  } else if (type === 'pick' && state.phase === 'pick') {
    mustDraw();
    const choice = state.choices[action.index];
    if (!choice) throw new GameError('Pick one of the three words.');
    beginDraw(state, ctx, choice);
  } else if (type === 'reroll' && state.phase === 'pick') {
    mustDraw();
    if (state.rerolls < 1) throw new GameError("You've already swapped your words.");
    state.rerolls -= 1;
    state.choices = deal(state, ctx);
    state.deadline = ctx.now + PICK_MS;
  } else if (type === 'guess' && (state.phase === 'draw' || state.phase === 'steal')) {
    guess(state, playerId, action.text, ctx);
  } else if (type === 'heard' && state.phase === 'draw') {
    // A teammate with no phone of their own shouted the answer, and the artist vouches for it.
    mustDraw();
    const by = ctx.players.find((player) => player.id === action.by);
    if (!by || by.id === state.drawer || (state.mode !== 'solo' && state.teams[by.id] !== state.turn)) {
      throw new GameError(state.mode !== 'solo' ? 'Pick someone on your team.' : 'Pick whoever said it.');
    }
    state.guesses = [...state.guesses, { by: by.id, text: state.word || '', verdict: 'right' as const, steal: false }].slice(-MAX_GUESSES);
    finish(state, ctx, 'guessed', by.id);
  } else if (type === 'giveUp' && state.phase === 'draw') {
    mustDraw();
    beginSteal(state, ctx);
  } else if (type === 'next' && state.phase === 'reveal') {
    nextTurn(state, ctx);
  } else {
    // Usually a tap that arrived just after the game moved on.
    throw new GameError("The game has moved on. Have another look.");
  }
}

function tick(state: State, ctx: C) {
  if (state.deadline === null || ctx.now < state.deadline) return;
  if (state.phase === 'pick') beginDraw(state, ctx, state.choices[0]);
  else if (state.phase === 'draw') beginSteal(state, ctx);
  else if (state.phase === 'steal') finish(state, ctx, 'missed');
  else if (state.phase === 'reveal') nextTurn(state, ctx);
}

/** The game master can move a stuck game on, but never hands anyone points. */
function master(state: State, action: any, ctx: C) {
  if (action?.type === 'shuffle') {
    if (state.mode === 'solo') throw new GameError('There are no teams in this game.');
    if (state.phase !== 'teams') throw new GameError('Teams can only be shuffled before the first drawing.');
    state.teams = {};
    shuffle(ctx.players).forEach((player, i) => (state.teams[player.id] = TEAMS[i % 2]));
  } else if (action?.type === 'skip') {
    if (state.phase === 'teams') act(state, '', { type: 'go' }, ctx);
    else if (state.phase === 'pick') {
      // Someone else on the team draws instead; the turn isn't used up.
      if (state.drawer) state.drew[state.drawer] = (state.drew[state.drawer] || 0) + 1;
      beginPick(state, ctx, state.turn, state.drawer);
    } else if (state.phase === 'draw' || state.phase === 'steal') finish(state, ctx, 'skipped');
    else if (state.phase === 'reveal') nextTurn(state, ctx);
    else throw new GameError('The game is over.');
  } else {
    throw new GameError("The game master can't do that here.");
  }
}

function playersChanged(state: State, ctx: C) {
  seatEveryone(state, ctx);
  const here = (id: string | null) => ctx.players.some((player) => player.id === id);
  if (state.drawer && !here(state.drawer)) {
    if (state.phase === 'pick') beginPick(state, ctx, state.turn, state.drawer);
    else if (state.phase === 'draw') finish(state, ctx, 'skipped');
  }
  if (state.phase === 'steal' && !stealers(state, ctx).length) finish(state, ctx, 'missed');
  // With no teams, one person can't play alone: whoever is left has nobody to guess for them.
  if (state.mode === 'solo' && ctx.players.length < 2 && (state.phase === 'pick' || state.phase === 'draw')) {
    clearTurn(state);
    state.phase = 'done';
    state.drawer = null;
    state.deadline = null;
  }
}

/** Whoever has the most points in a game without teams. Nobody, if nobody scored. */
function leaders(state: State) {
  const best = Math.max(0, ...Object.values(state.points));
  return best ? Object.keys(state.points).filter((id) => state.points[id] === best) : [];
}

function view(state: State, viewers: string[]): View {
  const drawing = !!state.drawer && viewers.includes(state.drawer);
  const open = state.phase === 'reveal' || state.phase === 'done';
  const { blue, red } = state.scores;
  const over = state.phase === 'done';
  return {
    mode: state.mode === 'solo' ? 'solo' : 'teams',
    phase: state.phase,
    teams: state.teams,
    scores: state.scores,
    points: state.points,
    n: state.n,
    total: state.total,
    turn: state.turn,
    drawer: state.drawer,
    deadline: state.deadline,
    drawFor: state.drawFor,
    blanks: state.word ? state.word.split(' ').map((part) => part.length) : null,
    stars: state.word ? state.stars : null,
    word: drawing || open ? state.word : null,
    choices: drawing && state.phase === 'pick' ? state.choices : null,
    rerolls: state.rerolls,
    pen: drawing && state.phase === 'draw' ? state.pen : null,
    sheet: state.sheet,
    guesses: state.guesses,
    stole: state.stole,
    result: state.result,
    history: state.history,
    winner: !over || state.mode === 'solo' ? null : blue === red ? 'tie' : blue > red ? 'blue' : 'red',
    winners: over && state.mode === 'solo' ? leaders(state) : [],
  };
}

/**
 * For the family leaderboard, once the game is over. Everyone on the winning team won.
 * Points go to whoever guessed or stole each word, and to the artist when their own team got it.
 */
function results(state: State, ctx: C) {
  if (state.mode === 'solo') {
    const top = leaders(state);
    return ctx.players.map((player) => ({ playerId: player.id, points: state.points[player.id] || 0, won: top.includes(player.id) }));
  }
  const { blue, red } = state.scores;
  const winner = blue === red ? null : blue > red ? 'blue' : 'red';
  return ctx.players.map((player) => ({
    playerId: player.id,
    points: state.history.reduce(
      (sum, round) => sum + (round.by === player.id || (round.outcome === 'guessed' && round.drawer === player.id) ? round.points : 0),
      0,
    ),
    won: winner !== null && state.teams[player.id] === winner,
  }));
}

/** How long everyone gets to see the answer before going back to a mini game. */
const ANSWER_MS = 5 * 1000;

const needsUntil = (state: State) => (state.phase === 'reveal' ? (state.deadline ?? 0) - REVEAL_MS + ANSWER_MS : null);

/** The artist, whoever may guess, and everyone for the answer. The team that's sitting out is free. */
function needs(state: State, ctx: C): string[] {
  const everyone = ctx.players.map((player) => player.id);
  if (state.phase === 'pick') return state.drawer ? [state.drawer] : [];
  if (state.phase === 'draw') return state.mode === 'solo' ? everyone : everyone.filter((id) => state.teams[id] === state.turn);
  if (state.phase === 'steal') return everyone.filter((id) => state.teams[id] === otherTeam(state.turn) && !state.stole.includes(id));
  return ctx.now < (needsUntil(state) ?? 0) ? everyone : [];
}

const sketch: GameDefinition<State, View, Settings> = {
  kind: 'sketch',
  minPlayers: 2,
  maxPlayers: 24,
  defaultSettings: DEFAULT_SETTINGS,
  cleanSettings,
  start,
  act,
  due: (state: State) => state.deadline,
  tick,
  master,
  playersChanged,
  isOver: (state: State) => state.phase === 'done',
  needs,
  needsUntil,
  results,
  view,
};

export default sketch;
