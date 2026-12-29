import { beforeEach, describe, expect, it } from 'vitest';
import fibs from '../lib/games/fibs';
import {
  CONFESS_MS,
  FIB_MS,
  FibsContext,
  FibsState,
  POINTS,
  VOTE_MS,
  dice,
  essence,
  revealTimeline,
  viewFibs,
} from '../lib/games/fibs/game';
import { QUESTIONS } from '../lib/games/fibs/questions';

const NAMES = ['Ann', 'Bob', 'Cy', 'Dee', 'Eve'];
let now = 0;
let players: { id: string; name: string; online: boolean }[] = [];
const ctx = (settings: any = { rounds: null }): FibsContext => ({ now, players: players as any, settings, people: [] });

/** A random number generator that gives the same game every time. */
function seed(start: number) {
  let value = start;
  dice.roll = () => {
    value = (value * 1664525 + 1013904223) % 2 ** 32;
    return value / 2 ** 32;
  };
}

function game(count = 4, settings?: any) {
  players = NAMES.slice(0, count).map((name) => ({ id: name.toLowerCase(), name, online: true }));
  return fibs.start(ctx(settings));
}
const act = (state: FibsState, id: string, action: any) => fibs.act(state, id, action, ctx());
const see = (state: FibsState, ...ids: string[]) => viewFibs(state, ids);
const refusal = (run: () => void) => {
  try {
    run();
  } catch (error: any) {
    return error.message;
  }
  return null;
};

/** Everyone answers their first question with "<name> truth". */
function confessAll(state: FibsState) {
  for (const p of players) {
    if (state.phase !== 'confess') break;
    act(state, p.id, { type: 'confess', questionId: see(state, p.id).mine[0].offers[0].id, text: `${p.name} truth` });
  }
}
const fibbers = (state: FibsState) => players.filter((p) => p.id !== see(state).subject);
function fibAll(state: FibsState) {
  for (const p of fibbers(state)) if (state.phase === 'fib') act(state, p.id, { type: 'fib', text: `${p.name} fib` });
}
const optionFor = (state: FibsState, text: string) => state.options.find((o) => o.text === text.toUpperCase())!.id;

beforeEach(() => {
  now = 1000;
  seed(7);
});

describe('questions', () => {
  it('each has a place for the name and three spare fibs of its own', () => {
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) {
      expect(q.ask).toContain('{name}');
      expect(q.you).not.toContain('{name}');
      expect(new Set(q.decoys.map(essence)).size).toBe(3);
    }
  });
});

describe('answering about yourself', () => {
  it('needs three players', () => {
    expect(refusal(() => game(2))).toBe('Family Fibs needs at least 3 players.');
  });

  it('offers each player three questions and starts once everyone has answered', () => {
    const state = game(3);
    const mine = see(state, 'ann').mine[0];
    expect(mine.offers).toHaveLength(3);
    expect(refusal(() => act(state, 'ann', { type: 'confess', questionId: 'nope', text: 'x' }))).toBe('Pick one of your questions.');
    expect(refusal(() => act(state, 'ann', { type: 'confess', questionId: mine.offers[0].id, text: ' ?! ' }))).toBe(
      'Type your answer first.',
    );
    act(state, 'ann', { type: 'swap' });
    expect(see(state, 'ann').mine[0].offers.map((o) => o.id)).not.toEqual(mine.offers.map((o) => o.id));
    confessAll(state);
    expect(state.phase).toBe('fib');
    expect(see(state).rounds).toBe(3);
    expect(refusal(() => act(state, 'ann', { type: 'swap' }))).toBe("You've already answered.");
  });

  it('starts without the slow ones when time runs out, but not with nobody', () => {
    const state = game(3);
    now += CONFESS_MS + 1;
    fibs.tick!(state, ctx());
    expect(state.phase).toBe('confess');
    expect(fibs.due!(state)).toBeGreaterThan(now);
    act(state, 'bob', { type: 'confess', questionId: see(state, 'bob').mine[0].offers[0].id, text: 'Bob truth' });
    expect(state.phase).toBe('confess');
    now = fibs.due!(state)! + 1;
    fibs.tick!(state, ctx());
    expect(state.phase).toBe('fib');
    expect(see(state).subject).toBe('bob');
  });

  it("doesn't wait for someone who has wandered off", () => {
    const state = game(4);
    players[3].online = false;
    for (const p of players.slice(0, 3)) {
      act(state, p.id, { type: 'confess', questionId: see(state, p.id).mine[0].offers[0].id, text: `${p.name} truth` });
    }
    expect(state.phase).toBe('fib');
  });
});

describe('a round', () => {
  it('keeps the truth and the authors from everyone until voting has closed', () => {
    const state = game(4);
    confessAll(state);
    const subject = see(state).subject!;
    const truth = state.truths[subject].text.toUpperCase();
    const [first, second] = fibbers(state);

    // While fibbing: the TV and the other players get the question and nothing else.
    for (const viewer of [[], [first.id]]) {
      const seen = JSON.stringify(see(state, ...viewer));
      expect(seen.toUpperCase()).not.toContain(truth);
    }
    expect(see(state, subject).mine[0].truth?.text.toUpperCase()).toBe(truth);
    expect(see(state).question).toContain(players.find((p) => p.id === subject)!.name);

    fibAll(state);
    expect(state.phase).toBe('vote');
    const tv = see(state);
    expect(tv.options!.map((o) => Object.keys(o))).toEqual(Array(4).fill(['id', 'text']));
    expect(tv.reveal).toBeNull();
    expect(tv.mine).toEqual([]);
    // A player learns which answer is their own, and nobody else's.
    const mine = see(state, first.id).mine[0];
    expect(mine.ownOption).toBe(optionFor(state, `${first.name} fib`));
    expect(JSON.stringify(see(state, first.id))).not.toContain(optionFor(state, `${second.name} fib`) + '","by');
    expect(see(state, subject).mine[0].ownOption).toBeNull();

    act(state, first.id, { type: 'vote', optionId: optionFor(state, truth) });
    expect(see(state).players.find((p) => p.id === first.id)!.done).toBe(true);
    expect(JSON.stringify(see(state))).not.toContain('voters');
    expect(see(state, second.id).mine[0].vote).toBeNull();
  });

  it('refuses the truth as a fib, your own fib as a vote, and anything from the subject', () => {
    const state = game(3);
    confessAll(state);
    const subject = see(state).subject!;
    const [first] = fibbers(state);
    expect(refusal(() => act(state, subject, { type: 'fib', text: 'hi' }))).toBe("This one is about you, so you can't fib.");
    expect(refusal(() => act(state, first.id, { type: 'fib', text: `the ${state.truths[subject].text}!!` }))).toBe(
      "That's suspiciously close to the truth. Fib harder!",
    );
    fibAll(state);
    expect(refusal(() => act(state, first.id, { type: 'vote', optionId: optionFor(state, `${first.name} fib`) }))).toBe(
      "That's your own fib.",
    );
    expect(refusal(() => act(state, subject, { type: 'vote', optionId: state.options[0].id }))).toBe(
      "This one is about you, so you can't vote.",
    );
    expect(refusal(() => act(state, first.id, { type: 'fib', text: 'late' }))).toBe('The game has already moved on.');
  });

  it('scores finding the truth, fooling people, and being unbelievable', () => {
    const state = game(4);
    confessAll(state);
    const subject = see(state).subject!;
    const [a, b, c] = fibbers(state);
    fibAll(state);
    const truth = state.options.find((o) => o.truth)!.id;
    act(state, a.id, { type: 'vote', optionId: truth });
    act(state, b.id, { type: 'vote', optionId: optionFor(state, `${a.name} fib`) });
    act(state, c.id, { type: 'vote', optionId: optionFor(state, `${a.name} fib`) });
    expect(state.phase).toBe('reveal');
    const view = see(state);
    expect(view.reveal!.gains).toEqual({
      [a.id]: POINTS.found + 2 * POINTS.fooled,
      [subject]: 2 * POINTS.unbelievable,
    });
    expect(view.players.find((p) => p.id === a.id)!.score).toBe(2000);
    // Least believed first, the truth last.
    const order = view.reveal!.options;
    expect(order[order.length - 1].truth).toBe(true);
    expect(order[order.length - 2]).toMatchObject({ by: [a.id], voters: [b.id, c.id] });
    expect(order[0].voters).toEqual([]);

    const timeline = revealTimeline(order);
    expect(timeline.steps.map((s) => s.kind)).toEqual(['intro', 'option', 'option', 'scores']);
    expect(fibs.due!(state)).toBe(now + timeline.length);
  });

  it('merges matching fibs and tops a small game up with spare ones', () => {
    const state = game(3);
    confessAll(state);
    const [a, b] = fibbers(state);
    act(state, a.id, { type: 'fib', text: 'A big dog.' });
    act(state, b.id, { type: 'fib', text: 'big  DOG' });
    expect(state.options).toHaveLength(4); // the truth, the shared fib and two spares
    const shared = state.options.find((o) => o.by.length === 2)!;
    expect(shared.text).toBe('A BIG DOG');
    expect(state.options.filter((o) => !o.truth && !o.by.length)).toHaveLength(2);
    expect(refusal(() => act(state, b.id, { type: 'vote', optionId: shared.id }))).toBe("That's your own fib.");
  });

  it('moves on by itself when time runs out', () => {
    const state = game(3);
    confessAll(state);
    now += FIB_MS;
    fibs.tick!(state, ctx());
    expect(state.phase).toBe('vote');
    expect(state.options).toHaveLength(4);
    now += VOTE_MS;
    fibs.tick!(state, ctx());
    expect(state.phase).toBe('reveal');
    now = fibs.due!(state)!;
    fibs.tick!(state, ctx());
    expect(state.phase).toBe('fib');
    expect(state.round).toBe(2);
  });
});

describe('a whole game', () => {
  function playRound(state: FibsState) {
    fibAll(state);
    const truth = state.options.find((o) => o.truth)!.id;
    for (const p of fibbers(state)) act(state, p.id, { type: 'vote', optionId: truth });
    now = fibs.due!(state)!;
    fibs.tick!(state, ctx());
  }

  it('gives everyone a round, then names the winners', () => {
    const state = game(4);
    confessAll(state);
    const subjects: string[] = [];
    while (state.phase !== 'over') {
      subjects.push(see(state).subject!);
      expect(see(state).reveal).toBeNull();
      playRound(state);
    }
    expect([...subjects].sort()).toEqual(['ann', 'bob', 'cy', 'dee']);
    expect(fibs.isOver!(state)).toBe(true);
    expect(fibs.due!(state)).toBeNull();
    const view = see(state);
    expect(view.players.every((p) => p.score === 3 * POINTS.found)).toBe(true);
    expect(view.awards).toEqual({ fibber: null, hound: { id: 'ann', count: 3 } });
    expect((fibs as any).results(state)).toContainEqual({ playerId: 'bob', points: 3 * POINTS.found, won: true });
  });

  it('can be cut short in the lobby', () => {
    const state = game(5, { rounds: 2 });
    confessAll(state);
    expect(see(state).rounds).toBe(2);
    playRound(state);
    expect(see(state).reveal).toBeNull();
    fibAll(state);
    const truth = state.options.find((o) => o.truth)!.id;
    for (const p of fibbers(state)) act(state, p.id, { type: 'vote', optionId: truth });
    expect(see(state).reveal!.last).toBe(true);
    now = fibs.due!(state)!;
    fibs.tick!(state, ctx());
    expect(state.phase).toBe('over');
  });

  it('lets a latecomer play, and gives them a round of their own', () => {
    const state = game(3);
    confessAll(state);
    players.push({ id: 'zed', name: 'Zed', online: true });
    fibs.playersChanged!(state, ctx());
    expect(see(state).rounds).toBe(3);
    const offers = see(state, 'zed').mine[0].offers;
    act(state, 'zed', { type: 'confess', questionId: offers[0].id, text: 'Zed truth' });
    expect(see(state).rounds).toBe(4);
    act(state, 'zed', { type: 'fib', text: 'Zed fib' });
    const subjects: string[] = [];
    while (state.phase !== 'over') {
      subjects.push(see(state).subject!);
      playRound(state);
    }
    expect(subjects).toContain('zed');
  });

  it("carries on when the subject or a fibber leaves", () => {
    const state = game(4);
    confessAll(state);
    const subject = see(state).subject!;
    const [a, b, c] = fibbers(state);
    act(state, a.id, { type: 'fib', text: 'one' });
    act(state, b.id, { type: 'fib', text: 'two' });
    players = players.filter((p) => p.id !== c.id && p.id !== subject);
    fibs.playersChanged!(state, ctx());
    expect(state.phase).toBe('vote');
    act(state, a.id, { type: 'vote', optionId: optionFor(state, 'two') });
    act(state, b.id, { type: 'vote', optionId: optionFor(state, 'one') });
    expect(state.phase).toBe('reveal');
    expect(see(state).reveal!.gains).toEqual({ [a.id]: POINTS.fooled, [b.id]: POINTS.fooled });
  });

  it('lets the game master skip the waiting, but nothing else', () => {
    const state = game(3);
    expect(refusal(() => fibs.master!(state, { type: 'skip' }, ctx()))).toBe('Somebody has to answer a question first.');
    act(state, 'ann', { type: 'confess', questionId: see(state, 'ann').mine[0].offers[0].id, text: 'x' });
    fibs.master!(state, { type: 'skip' }, ctx());
    expect(state.phase).toBe('fib');
    fibs.master!(state, { type: 'skip' }, ctx());
    fibs.master!(state, { type: 'skip' }, ctx());
    expect(state.phase).toBe('reveal');
    expect(see(state).reveal!.gains).toEqual({});
    expect(refusal(() => fibs.master!(state, { type: 'win' }, ctx()))).toBe('Unknown action.');
    expect(refusal(() => act(state, 'ann', { type: 'skip' }))).toBe('Unknown action.');
  });
});
