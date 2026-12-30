// The rules of Drawing Telephone. See types.ts for how the game goes.

import { randomHex } from '../cloudflare';
import { GameError, randomItem, shuffle } from '../kit/store';
import { Ctx, GameDefinition } from '../kit/types';
import { IDEAS } from './prompts';
import {
  Chain,
  DEFAULT_SETTINGS,
  DRAWING_MS,
  Entry,
  GRACE_MS,
  IDLE_LIMIT_MS,
  MAX_TEXT,
  MyTask,
  RESULT_MS,
  SECOND_OPTIONS,
  STEP_OPTIONS,
  SURVIVED_POINTS,
  Settings,
  State,
  Status,
  TEXT_MS,
  Task,
  TaskKind,
  VOTE_MS,
  VOTE_POINTS,
  View,
  lookLimit,
} from './types';

type C = Ctx<Settings>;

export const cleanText = (raw: unknown) => (typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : '');

/** For telling whether a phrase made it to the end: capitals, punctuation and "a"/"the" don't matter. */
export const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(' ')
    .filter((word) => word && !['a', 'an', 'the'].includes(word))
    .join(' ');

/** A chain is as long as the game master chose, but never longer than the number of players, and it ends on a guess. */
export function stepsFor(players: number, most: number) {
  const steps = Math.min(players, most);
  return Math.max(3, steps % 2 ? steps : steps - 1);
}

function freshIdeas(state: State, count: number) {
  const ideas: string[] = [];
  for (let tries = 0; ideas.length < count && tries < 200; tries++) {
    const idea = randomItem(IDEAS);
    if (ideas.includes(idea) || (state.usedIdeas.includes(idea) && state.usedIdeas.length < IDEAS.length - count)) continue;
    ideas.push(idea);
    state.usedIdeas.push(idea);
  }
  return ideas;
}

const last = (chain: Chain): Entry | undefined => chain.entries[chain.entries.length - 1];

/** Hands every player the chain that has reached them. */
function startStep(state: State, ctx: C) {
  const here = new Map(ctx.players.map((player) => [player.id, player]));
  const count = state.order.length;
  state.tasks = {};
  state.pens = {};
  state.stepStart = ctx.now;
  state.order.forEach((id, i) => {
    const player = here.get(id);
    if (!player) return; // they left: their chain waits a step
    const chain = (((i - state.step) % count) + count) % count;
    const before = last(state.chains[chain]);
    const kind: TaskKind = !before ? 'write' : before.kind === 'text' ? 'draw' : 'guess';
    const slow = state.idle.includes(id) || !player.online;
    const task: Task = {
      chain,
      kind,
      pen: null,
      sheet: null,
      ideas: kind === 'write' ? freshIdeas(state, 3) : [],
      opened: null,
      deadline: null,
      limit: ctx.now + (slow ? IDLE_LIMIT_MS : lookLimit(state.seconds)),
      done: false,
    };
    if (kind === 'draw') {
      task.pen = `p${randomHex(12)}`;
      task.sheet = randomHex(12);
      state.pens[task.pen] = task.sheet;
    }
    state.tasks[id] = task;
  });
  if (!Object.keys(state.tasks).length) advance(state, ctx);
}

/** Adds a player's step to their chain, or nothing if they ran out of time with nothing to show. */
function finish(state: State, id: string, made: { text?: string; drew?: boolean } | null) {
  const task = state.tasks[id];
  if (!task || task.done) return;
  task.done = true;
  if (task.pen) delete state.pens[task.pen];
  const chain = state.chains[task.chain];
  const entry = { by: id, byName: state.names[id] || 'Someone', auto: false, votes: 0 };
  if (task.kind === 'draw') {
    if (made?.drew) chain.entries.push({ ...entry, kind: 'draw', text: null, sheet: task.sheet });
  } else if (made?.text) {
    chain.entries.push({ ...entry, kind: 'text', text: made.text, sheet: null });
  } else if (task.kind === 'write') {
    // A chain has to start with something, so the game picks for them.
    chain.entries.push({ ...entry, kind: 'text', text: task.ideas[0] || randomItem(IDEAS), sheet: null, auto: true });
  }
}

function advance(state: State, ctx: C) {
  state.step += 1;
  if (state.step < state.steps) return startStep(state, ctx);
  state.tasks = {};
  state.pens = {};
  showChain(state, -1, ctx);
}

const moveOnIfDone = (state: State, ctx: C) => {
  if (state.phase === 'play' && Object.values(state.tasks).every((task) => task.done)) advance(state, ctx);
};

const entryMs = (entry: Entry) => (entry.kind === 'draw' ? DRAWING_MS : TEXT_MS);

/** Starts playing back the next chain worth showing after `after`, or ends the game. */
function showChain(state: State, after: number, ctx: C) {
  const next = state.chains.findIndex((chain, i) => i > after && chain.entries.length > 1);
  if (next < 0) {
    state.phase = 'done';
    state.show = null;
    return;
  }
  state.phase = 'show';
  state.show = { chain: next, shown: 1, stage: 'reveal', until: ctx.now + entryMs(state.chains[next].entries[0]), votes: {} };
}

/** Who may vote on a chain: anyone playing, as long as there's a step in it that isn't theirs. */
const canVote = (chain: Chain, id: string) => chain.entries.some((entry) => entry.by !== id);

function countVotes(state: State, ctx: C) {
  const show = state.show!;
  const chain = state.chains[show.chain];
  for (const pick of Object.values(show.votes)) {
    const entry = chain.entries[pick];
    if (!entry) continue;
    entry.votes += 1;
    state.points[entry.by] = (state.points[entry.by] || 0) + VOTE_POINTS;
  }
  const first = chain.entries[0];
  const end = last(chain)!;
  chain.survived = end !== first && end.kind === 'text' && plain(end.text || '') === plain(first.text || '') && !!plain(first.text || '');
  if (chain.survived) {
    for (const id of new Set(chain.entries.map((entry) => entry.by))) state.points[id] = (state.points[id] || 0) + SURVIVED_POINTS;
  }
  show.stage = 'result';
  show.until = ctx.now + RESULT_MS;
}

/** The next moment of the show: another step of the chain, then the vote, then its result, then the next chain. */
function showOn(state: State, ctx: C) {
  const show = state.show!;
  const chain = state.chains[show.chain];
  if (show.stage === 'reveal' && show.shown < chain.entries.length) {
    show.until = ctx.now + entryMs(chain.entries[show.shown]);
    show.shown += 1;
  } else if (show.stage === 'reveal') {
    show.stage = 'vote';
    show.until = ctx.now + VOTE_MS;
    if (!ctx.players.some((player) => canVote(chain, player.id))) countVotes(state, ctx);
  } else if (show.stage === 'vote') countVotes(state, ctx);
  else showChain(state, show.chain, ctx);
}

function winners(state: State) {
  const best = Math.max(0, ...Object.values(state.points));
  return best > 0 ? Object.keys(state.points).filter((id) => state.points[id] === best) : [];
}

const telephone: GameDefinition<State, View, Settings> = {
  kind: 'telephone',
  minPlayers: 3,
  maxPlayers: 16,
  defaultSettings: DEFAULT_SETTINGS,
  cleanSettings: (raw: any, current) => ({
    seconds: SECOND_OPTIONS.includes(raw?.seconds) ? raw.seconds : current.seconds,
    steps: STEP_OPTIONS.includes(raw?.steps) ? raw.steps : current.steps,
  }),

  start(ctx) {
    const order = shuffle(ctx.players.map((player) => player.id));
    const names = Object.fromEntries(ctx.players.map((player) => [player.id, player.name]));
    const state: State = {
      phase: 'play',
      order,
      names,
      seconds: ctx.settings.seconds,
      steps: stepsFor(order.length, ctx.settings.steps),
      step: 0,
      stepStart: ctx.now,
      chains: order.map((id) => ({ owner: id, ownerName: names[id], entries: [], survived: false })),
      tasks: {},
      pens: {},
      idle: [],
      show: null,
      points: Object.fromEntries(order.map((id) => [id, 0])),
      usedIdeas: [],
    };
    startStep(state, ctx);
    return state;
  },

  act(state, playerId, action, ctx) {
    if (action?.type === 'vote') {
      const show = state.show;
      if (state.phase !== 'show' || show?.stage !== 'vote') throw new GameError('The vote is over.');
      const chain = state.chains[show.chain];
      const entry = chain.entries[action.entry];
      if (!Number.isInteger(action.entry) || !entry) throw new GameError('Pick one of the steps.', 400);
      if (entry.by === playerId) throw new GameError("You can't vote for your own.");
      show.votes[playerId] = action.entry;
      const waiting = ctx.players.some((player) => player.online && canVote(chain, player.id) && show.votes[player.id] === undefined);
      if (!waiting) countVotes(state, ctx);
      return;
    }

    const task = state.tasks[playerId];
    if (state.phase !== 'play' || !task) throw new GameError('The game has already moved on.');
    if (task.done) throw new GameError("You've already sent this one.");

    if (action?.type === 'open') {
      if (task.opened !== null) return;
      task.opened = ctx.now;
      task.deadline = ctx.now + state.seconds * 1000;
      state.idle = state.idle.filter((id) => id !== playerId);
      return;
    }
    if (action?.type !== 'submit') throw new GameError('Unknown action.', 400);
    if (task.opened === null) throw new GameError('Look at it first.');
    const timeUp = action.timeUp === true;
    if (task.kind === 'draw') {
      const drew = Number.isInteger(action.strokes) && action.strokes > 0;
      if (!drew && !timeUp) throw new GameError('Draw something first.', 400);
      finish(state, playerId, { drew });
    } else {
      const text = cleanText(action.text);
      if (!text && !timeUp) throw new GameError(task.kind === 'write' ? 'Write something first.' : 'Type a guess first.', 400);
      finish(state, playerId, { text });
    }
    moveOnIfDone(state, ctx);
  },

  due(state) {
    if (state.phase === 'show') return state.show!.until;
    if (state.phase !== 'play') return null;
    const times = Object.values(state.tasks)
      .filter((task) => !task.done)
      .map((task) => (task.deadline !== null ? task.deadline + GRACE_MS : task.limit));
    return times.length ? Math.min(...times) : null;
  },

  tick(state, ctx) {
    if (state.phase === 'show') return showOn(state, ctx);
    if (state.phase !== 'play') return;
    for (const [id, task] of Object.entries(state.tasks)) {
      if (task.done) continue;
      if (task.deadline !== null ? task.deadline + GRACE_MS > ctx.now : task.limit > ctx.now) continue;
      if (task.opened === null && !state.idle.includes(id)) state.idle.push(id);
      finish(state, id, null);
    }
    moveOnIfDone(state, ctx);
  },

  // The game master can stop waiting for people, but can't write, draw or vote for anyone.
  master(state, action, ctx) {
    if (action?.type !== 'skip') throw new GameError('Unknown action.', 400);
    if (state.phase === 'show') return showOn(state, ctx);
    if (state.phase !== 'play') throw new GameError('The game is over.');
    for (const id of Object.keys(state.tasks)) finish(state, id, null);
    moveOnIfDone(state, ctx);
  },

  playersChanged(state, ctx) {
    for (const player of ctx.players) state.names[player.id] ||= player.name;
    if (state.phase !== 'play') return;
    const here = new Set(ctx.players.map((player) => player.id));
    for (const id of Object.keys(state.tasks)) if (!here.has(id)) finish(state, id, null);
    moveOnIfDone(state, ctx);
  },

  isOver: (state) => state.phase === 'done',

  // Whoever still has a step to do. The show is for everyone, apart from those who have voted already.
  needs(state, ctx) {
    if (state.phase === 'play') return Object.keys(state.tasks).filter((id) => !state.tasks[id].done);
    if (state.phase !== 'show') return [];
    const show = state.show!;
    const everyone = ctx.players.map((player) => player.id);
    if (show.stage !== 'vote') return everyone;
    return everyone.filter((id) => show.votes[id] === undefined && canVote(state.chains[show.chain], id));
  },

  results(state, ctx) {
    const won = winners(state);
    return ctx.players.filter((player) => state.order.includes(player.id)).map((player) => ({ playerId: player.id, points: state.points[player.id] || 0, won: won.includes(player.id) }));
  },

  view(state, viewers) {
    const status: Record<string, Status> = {};
    const tasks: Record<string, MyTask> = {};
    const counts: Record<TaskKind, number> = { write: 0, draw: 0, guess: 0 };
    for (const [id, task] of Object.entries(state.tasks)) {
      status[id] = task.done ? 'done' : task.opened !== null ? 'working' : 'waiting';
      counts[task.kind] += 1;
      if (!viewers.includes(id)) continue;
      // What they were handed only shows once they say they're looking, so whoever held the phone before can't peek.
      const before = task.opened !== null && !task.done ? last(state.chains[task.chain]) : undefined;
      tasks[id] = {
        kind: task.kind,
        opened: task.opened !== null,
        deadline: task.deadline,
        done: task.done,
        pen: task.opened !== null && !task.done ? task.pen : null,
        ideas: task.opened !== null && !task.done ? task.ideas : [],
        text: before?.text ?? null,
        sheet: before?.sheet ?? null,
        from: before?.byName ?? null,
      };
    }
    const doing: TaskKind = counts.draw >= counts.guess && counts.draw >= counts.write && counts.draw > 0 ? 'draw' : counts.guess > counts.write ? 'guess' : state.step === 0 ? 'write' : state.step % 2 ? 'draw' : 'guess';

    let show: View['show'] = null;
    if (state.phase === 'show' && state.show) {
      const chain = state.chains[state.show.chain];
      const worth = state.chains.map((each, i) => (each.entries.length > 1 ? i : -1)).filter((i) => i >= 0);
      const open = state.show.stage !== 'reveal';
      show = {
        chain: state.show.chain,
        n: worth.indexOf(state.show.chain) + 1,
        of: worth.length,
        ownerName: chain.ownerName,
        entries: chain.entries.slice(0, open ? chain.entries.length : state.show.shown),
        length: chain.entries.length,
        stage: state.show.stage,
        until: state.show.until,
        voted: Object.keys(state.show.votes),
        myVotes: Object.fromEntries(Object.entries(state.show.votes).filter(([id]) => viewers.includes(id))),
        survived: state.show.stage === 'result' && chain.survived,
      };
    }
    const over = state.phase === 'done';
    return {
      phase: state.phase,
      order: state.order,
      seconds: state.seconds,
      steps: state.steps,
      step: state.step,
      doing,
      status,
      tasks,
      show,
      chains: over ? state.chains.filter((chain) => chain.entries.length > 1) : [],
      points: state.points,
      winners: over ? winners(state) : [],
    };
  },
};

export default telephone;
