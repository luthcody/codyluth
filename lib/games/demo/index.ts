// "Lone Number": a tiny example game that uses every part of the kit. Copy its shape.
// Everyone secretly picks a number from 1 to 5. You score your number, but only if
// nobody else picked it. Three rounds.

import { GameError } from '../kit/store';
import { Ctx, GameDefinition } from '../kit/types';

export type DemoSettings = { rounds: number };

type State = {
  round: number;
  rounds: number;
  step: 'pick' | 'reveal' | 'done';
  /** Game clock time at which this step ends by itself. */
  until: number;
  picks: Record<string, number>;
  scores: Record<string, number>;
};

/** What a device sees. Other people's picks stay hidden until the reveal. */
export type DemoView = Pick<State, 'round' | 'rounds' | 'step' | 'until' | 'scores'> & {
  picked: string[];
  /** Everyone's picks at the reveal. Before it, only the picks of the players on this device. */
  picks: Record<string, number>;
};

const PICK_MS = 20000;
const REVEAL_MS = 7000;

function reveal(state: State, ctx: Ctx) {
  const counts: Record<number, number> = {};
  for (const pick of Object.values(state.picks)) counts[pick] = (counts[pick] || 0) + 1;
  for (const [id, pick] of Object.entries(state.picks)) {
    if (counts[pick] === 1) state.scores[id] = (state.scores[id] || 0) + pick;
  }
  state.step = 'reveal';
  state.until = ctx.now + REVEAL_MS;
}

function next(state: State, ctx: Ctx) {
  if (state.step === 'pick') return reveal(state, ctx);
  if (state.round >= state.rounds) {
    state.step = 'done';
    return;
  }
  state.round += 1;
  state.step = 'pick';
  state.picks = {};
  state.until = ctx.now + PICK_MS;
}

const demo: GameDefinition<State, DemoView, DemoSettings> = {
  kind: 'demo',
  minPlayers: 2,
  defaultSettings: { rounds: 3 },
  cleanSettings: (raw: any) => ({ rounds: [1, 3, 5].includes(raw?.rounds) ? raw.rounds : 3 }),

  start: (ctx) => ({ round: 1, rounds: ctx.settings.rounds, step: 'pick', until: ctx.now + PICK_MS, picks: {}, scores: {} }),

  act(state, playerId, action, ctx) {
    if (action?.type !== 'pick') throw new GameError('Unknown action.', 400);
    if (state.step !== 'pick') throw new GameError('Too late for this round.');
    if (![1, 2, 3, 4, 5].includes(action.number)) throw new GameError('Pick a number from 1 to 5.', 400);
    state.picks[playerId] = action.number;
    // No need to wait for the timer once everyone who is here has picked.
    if (ctx.players.every((p) => state.picks[p.id] || !p.online)) reveal(state, ctx);
  },

  due: (state) => (state.step === 'done' ? null : state.until),
  tick: next,

  // The game master can hurry things along, but can't pick for anyone.
  master(state, action, ctx) {
    if (action?.type !== 'skip') throw new GameError('Unknown action.', 400);
    next(state, ctx);
  },

  playersChanged(state, ctx) {
    const here = new Set(ctx.players.map((p) => p.id));
    for (const id of Object.keys(state.picks)) if (!here.has(id)) delete state.picks[id];
  },

  isOver: (state) => state.step === 'done',

  // Whoever hasn't picked yet. Everyone else is free to play a mini game.
  needs: (state, ctx) => (state.step === 'pick' ? ctx.players.filter((p) => !state.picks[p.id]).map((p) => p.id) : []),

  // For the leaderboard: everyone's points, and a win for whoever has the most.
  results(state, ctx) {
    const best = Math.max(0, ...ctx.players.map((p) => state.scores[p.id] || 0));
    return ctx.players.map((p) => {
      const points = state.scores[p.id] || 0;
      return { playerId: p.id, points, won: best > 0 && points === best };
    });
  },

  view(state, viewers) {
    const { round, rounds, step, until, scores } = state;
    const open = step !== 'pick';
    const picks = Object.fromEntries(Object.entries(state.picks).filter(([id]) => open || viewers.includes(id)));
    return { round, rounds, step, until, scores, picked: Object.keys(state.picks), picks };
  },
};

export default demo;
