import { describe, expect, it } from 'vitest';
import bingo, { BingoSettings, BingoState, LEAD_IN_MS, PARTY_MS, SHOUT_WINDOW_MS, dealCard, linesOf, sizesFor } from '../lib/games/bingo';
import { Ctx } from '../lib/games/kit/types';

const people = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `f${String(i).padStart(2, '0')}`, name: `Face ${i}`, focus: { x: 50, y: 30, zoom: 1 } }));
const players = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, online: true }));

function context(now: number, playerCount = 3, pool = 0, settings: Partial<BingoSettings> = {}): Ctx<BingoSettings> {
  return { now, players: players(playerCount), people: people(pool), settings: { ...bingo.defaultSettings!, ...settings } };
}

const deal = (pool = 14, playerCount = 3, settings: Partial<BingoSettings> = {}) => bingo.start(context(0, playerCount, pool, settings));

/** Runs the clock forward the way the base does: one tick each time something is due. */
function runTo(state: BingoState, now: number, playerCount = 3) {
  for (let due = bingo.due!(state); due !== null && due <= now; due = bingo.due!(state)) bingo.tick!(state, context(due, playerCount));
}

/** Calls faces until the player's card can win, stamping as it goes. Returns the time it stopped at. */
function playUntilReady(state: BingoState, playerId: string, from = 0) {
  let now = from;
  for (let i = 0; i < 200; i++) {
    const card = bingo.view(state, [playerId], context(now)).cards[0];
    for (const square of card.ready) bingo.act(state, playerId, { type: 'mark', square }, context(now));
    if (bingo.view(state, [playerId], context(now)).cards[0].canShout) return now;
    now = bingo.due!(state)!;
    bingo.tick!(state, context(now));
  }
  throw new Error('never got a winning card');
}

describe('cards', () => {
  it('picks the biggest card the photo pool can fill', () => {
    expect(sizesFor(8)).toEqual([]);
    expect(sizesFor(14)).toEqual([3]);
    expect(sizesFor(20)).toEqual([3, 4]);
    expect(sizesFor(200)).toEqual([3, 4, 5]);
    expect(deal(14).size).toBe(3);
    expect(deal(200).size).toBe(5);
    expect(deal(200, 3, { size: 3 }).size).toBe(3);
    expect(deal(14, 3, { size: 5 }).size).toBe(3);
  });

  it('refuses to start with too few photos', () => {
    expect(() => deal(8)).toThrow('at least 9 family photos');
  });

  it('gives every player a different card, even when the whole family only just fills one', () => {
    for (const pool of [9, 14, 30]) {
      const state = deal(pool, 12);
      const cards = Object.values(state.cards).map((card) => card.cells.join());
      expect(new Set(cards).size).toBe(12);
      for (const card of Object.values(state.cards)) {
        const faces = card.cells.filter(Boolean);
        expect(new Set(faces).size).toBe(faces.length);
        expect(faces.every((id) => state.order.some((person) => person.id === id))).toBe(true);
      }
    }
  });

  it('spreads faces around when there are plenty', () => {
    const ids = people(16).map((person) => person.id);
    const first = dealCard(ids, 3, []);
    const second = dealCard(ids, 3, [first]);
    const shared = second.cells.filter((id) => first.cells.includes(id)).length;
    expect(shared).toBeLessThanOrEqual(5); // two cards of 9 from 16 must share at least 2
  });

  it('puts a free square in the middle of a 5 by 5 card', () => {
    const state = deal(40);
    const card = bingo.view(state, ['p0'], context(0)).cards[0];
    expect(card.cells).toHaveLength(25);
    expect(card.cells[12]).toBeNull();
    expect(card.marked).toEqual([12]);
  });

  it('only puts as many faces in the tumbler as a short round needs', () => {
    expect(deal(200, 3, { size: 3 }).order).toHaveLength(16);
    expect(deal(200).order).toHaveLength(40);
    expect(deal(12).order).toHaveLength(12);
  });

  it('knows every line on a card', () => {
    expect(linesOf(3)).toHaveLength(8);
    expect(linesOf(5)).toContainEqual([4, 8, 12, 16, 20]);
  });
});

describe('calling', () => {
  it('waits, then calls one face at a time', () => {
    const state = deal();
    expect(bingo.due!(state)).toBe(LEAD_IN_MS);
    expect(bingo.view(state, [], context(0)).calls).toEqual([]);
    runTo(state, LEAD_IN_MS);
    expect(bingo.view(state, [], context(LEAD_IN_MS)).calls).toEqual([state.order[0].id]);
    runTo(state, LEAD_IN_MS + state.speed * 2);
    expect(state.called).toBe(3);
  });

  it('never tells a screen who is coming next', () => {
    const state = deal();
    runTo(state, LEAD_IN_MS);
    const seen = bingo.view(state, ['p0'], context(LEAD_IN_MS));
    expect(seen.pool.map((person) => person.id)).toEqual(state.order.map((person) => person.id).sort());
    expect(JSON.stringify(seen)).not.toContain('"order"');
  });

  it('stops when the tumbler is empty', () => {
    const state = deal(9, 1, { assist: false });
    runTo(state, 10 * 60 * 1000, 1);
    expect(state.called).toBe(9);
    expect(bingo.due!(state)).toBeNull();
  });

  it("lets the game master bring the next face out early, but not choose it", () => {
    const state = deal();
    const order = state.order.map((person) => person.id);
    bingo.master!(state, { type: 'next' }, context(100));
    expect(state.called).toBe(1);
    expect(bingo.due!(state)).toBe(100 + state.speed);
    expect(state.order.map((person) => person.id)).toEqual(order);
  });
});

describe('stamping', () => {
  it('only stamps faces that have been called', () => {
    const state = deal(14, 3, { assist: false });
    runTo(state, LEAD_IN_MS);
    const card = bingo.view(state, ['p0'], context(LEAD_IN_MS)).cards[0];
    const notCalled = card.cells.findIndex((person) => person!.id !== state.order[0].id);
    expect(() => bingo.act(state, 'p0', { type: 'mark', square: notCalled }, context(LEAD_IN_MS))).toThrow("hasn't been called");
    expect(() => bingo.act(state, 'nobody', { type: 'mark', square: 0 }, context(LEAD_IN_MS))).toThrow("isn't in play");
  });

  it('shows a called face as waiting until it is stamped', () => {
    const state = deal(9, 1, { assist: false });
    runTo(state, LEAD_IN_MS, 1);
    let card = bingo.view(state, ['p0'], context(LEAD_IN_MS)).cards[0];
    expect(card.ready).toHaveLength(1);
    bingo.act(state, 'p0', { type: 'mark', square: card.ready[0] }, context(LEAD_IN_MS));
    card = bingo.view(state, ['p0'], context(LEAD_IN_MS)).cards[0];
    expect(card.ready).toEqual([]);
    expect(card.marked).toHaveLength(1);
  });

  it('catches up for anyone who missed a face once the next one is out', () => {
    const state = deal(9, 1);
    runTo(state, LEAD_IN_MS, 1);
    expect(bingo.view(state, ['p0'], context(LEAD_IN_MS)).cards[0].marked).toEqual([]);
    runTo(state, LEAD_IN_MS + state.speed, 1);
    const card = bingo.view(state, ['p0'], context(LEAD_IN_MS + state.speed)).cards[0];
    expect(card.marked).toHaveLength(1);
    expect(card.ready).toHaveLength(1);
  });

  it('gives no card away to a TV', () => {
    const state = deal();
    expect(bingo.view(state, [], context(0)).cards).toEqual([]);
    expect(bingo.view(state, [], context(0)).progress).toHaveLength(3);
  });
});

describe('winning', () => {
  it("won't take a shout without a line", () => {
    const state = deal();
    runTo(state, LEAD_IN_MS);
    expect(() => bingo.act(state, 'p0', { type: 'bingo' }, context(LEAD_IN_MS))).toThrow('Not quite bingo');
  });

  it('plays for a line, cheers, then plays on for the whole card', () => {
    const state = deal(9, 2);
    let now = playUntilReady(state, 'p0');
    bingo.act(state, 'p0', { type: 'bingo' }, context(now, 2));
    expect(state.winners).toEqual([{ playerId: 'p0', stage: 'line', squares: expect.any(Array) }]);
    expect(state.winners[0].squares).toHaveLength(3);

    // Calling stops while others get their chance to shout.
    const called = state.called;
    expect(bingo.due!(state)).toBe(now + SHOUT_WINDOW_MS);
    expect(bingo.view(state, [], context(now, 2)).nextAt).toBeNull();

    now += SHOUT_WINDOW_MS;
    bingo.tick!(state, context(now, 2));
    expect(state.stage).toBe('full');
    expect(state.phase).toBe('play');
    expect(state.called).toBe(called);
    if (called < 9) expect(bingo.due!(state)).toBe(now + PARTY_MS);

    now = playUntilReady(state, 'p0', now);
    bingo.act(state, 'p0', { type: 'bingo' }, context(now, 2));
    bingo.tick!(state, context(now + SHOUT_WINDOW_MS, 2));
    expect(state.phase).toBe('over');
    expect(bingo.isOver!(state)).toBe(true);
    expect(bingo.due!(state)).toBeNull();
    const seen = bingo.view(state, ['p0'], context(now + SHOUT_WINDOW_MS, 2));
    expect(seen.winners.map((w) => w.stage)).toEqual(['line', 'full']);
    expect(seen.winners[1].cells).toHaveLength(9);
    expect(seen.cards[0].won).toHaveLength(9);
  });

  it('scores a point for a line and three for the whole card', () => {
    const state = deal(9, 2);
    let now = playUntilReady(state, 'p1');
    bingo.act(state, 'p1', { type: 'bingo' }, context(now, 2));
    now += SHOUT_WINDOW_MS;
    bingo.tick!(state, context(now, 2));
    now = playUntilReady(state, 'p0', now);
    bingo.act(state, 'p0', { type: 'bingo' }, context(now, 2));
    bingo.tick!(state, context(now + SHOUT_WINDOW_MS, 2));
    expect(bingo.results(state)).toEqual([
      { playerId: 'p0', points: 3, won: true },
      { playerId: 'p1', points: 1, won: false },
    ]);
  });

  it('ends after the line when that is all the game master asked for', () => {
    const state = deal(14, 2, { goal: 'line' });
    const now = playUntilReady(state, 'p1');
    bingo.act(state, 'p1', { type: 'bingo' }, context(now, 2));
    bingo.tick!(state, context(now + SHOUT_WINDOW_MS, 2));
    expect(state.phase).toBe('over');
  });

  it('goes straight for the whole card when asked', () => {
    const state = deal(9, 1, { goal: 'full' });
    expect(state.stage).toBe('full');
    const now = playUntilReady(state, 'p0');
    expect(state.called).toBe(9);
    bingo.act(state, 'p0', { type: 'bingo' }, context(now, 1));
    expect(state.winners[0].squares).toHaveLength(9);
  });

  it('lets everyone who finished on the same face share the win', () => {
    // With 9 photos every card holds everyone, so both cards fill on the last face.
    const state = deal(9, 2, { goal: 'full' });
    const now = playUntilReady(state, 'p0');
    bingo.act(state, 'p0', { type: 'bingo' }, context(now, 2));
    for (const square of bingo.view(state, ['p1'], context(now, 2)).cards[0].ready) {
      bingo.act(state, 'p1', { type: 'mark', square }, context(now + 1000, 2));
    }
    bingo.act(state, 'p1', { type: 'bingo' }, context(now + 2000, 2));
    bingo.act(state, 'p1', { type: 'bingo' }, context(now + 2500, 2)); // a second tap changes nothing
    expect(state.hold!.closeAt).toBe(now + SHOUT_WINDOW_MS);
    bingo.tick!(state, context(now + SHOUT_WINDOW_MS, 2));
    expect(state.winners.map((w) => w.playerId)).toEqual(['p0', 'p1']);
    expect(() => bingo.act(state, 'p1', { type: 'bingo' }, context(now + SHOUT_WINDOW_MS + 1, 2))).toThrow("isn't in play");
  });
});

describe('people coming and going', () => {
  it('deals a card to someone who joins halfway through', () => {
    const state = deal(14, 2);
    runTo(state, LEAD_IN_MS + state.speed * 3, 2);
    bingo.playersChanged!(state, context(LEAD_IN_MS + state.speed * 3, 3));
    const card = bingo.view(state, ['p2'], context(LEAD_IN_MS + state.speed * 3)).cards[0];
    expect(card.cells).toHaveLength(9);
    expect(Object.keys(state.cards)).toHaveLength(3);
  });

  it('keeps going when someone leaves', () => {
    const state = deal(14, 3);
    bingo.playersChanged!(state, context(100, 2));
    expect(() => bingo.view(state, ['p0'], context(100, 2))).not.toThrow();
  });

  it('cleans up whatever settings a browser sends', () => {
    const current = bingo.defaultSettings!;
    expect(bingo.cleanSettings!({ size: 7, goal: 'everything', speed: 1, assist: 'yes' }, current)).toEqual(current);
    expect(bingo.cleanSettings!({ size: 4, goal: 'line', speed: 5000, assist: false }, current)).toEqual({ size: 4, goal: 'line', speed: 5000, assist: false });
    expect(bingo.cleanSettings!(null, current)).toEqual(current);
  });
});
