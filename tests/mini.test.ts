import { describe, expect, it } from 'vitest';
import bingo from '../lib/games/bingo';
import fibs from '../lib/games/fibs';
import type { Ctx, GameView } from '../lib/games/kit/types';
import boxes, { FLAT, SIDE, linesAround } from '../lib/games/mini/boxes';
import four, { COLUMNS } from '../lib/games/mini/four';
import race, { FINDS } from '../lib/games/mini/race';
import rps, { beats } from '../lib/games/mini/rps';
import ttt, { lineIn } from '../lib/games/mini/ttt';
import type { LoungeView, MiniView } from '../lib/games/mini/types';
import mostLikely from '../lib/games/most-likely';
import { CROWN_AT_MS } from '../lib/games/most-likely/types';
import sketch from '../lib/games/sketch';
import telephone from '../lib/games/telephone';
import { addPeople, call, database, env, setUpDatabase, startGame } from './helpers';

const family = Array.from({ length: 16 }, (_, i) => ({ id: `f${i}`, name: `Face ${i}`, focus: { x: 50, y: 50, zoom: 1 } }));

describe('the mini games', () => {
  it('Rock Paper Scissors: what beats what, picks stay secret, first to three', () => {
    expect([beats(['rock', 'scissors']), beats(['scissors', 'paper']), beats(['paper', 'rock'])]).toEqual([0, 0, 0]);
    expect([beats(['scissors', 'rock']), beats(['paper', 'paper'])]).toEqual([1, null]);
    const state = rps.start(0, []);
    rps.play(state, 1, { pick: 'rock' });
    expect(rps.view(state, [0])).toMatchObject({ picked: [false, true], picks: [null, null] });
    expect(rps.view(state, [1]).picks).toEqual([null, 'rock']);
    expect(rps.waitingOn(state)).toEqual([0]);
    expect(() => rps.play(state, 1, { pick: 'paper' })).toThrow('already picked');
    expect(() => rps.play(state, 0, { pick: 'lizard' })).toThrow();
    rps.play(state, 0, { pick: 'paper' });
    for (let i = 0; i < 2; i++) {
      expect(rps.winner(state)).toBe(null);
      rps.play(state, 0, { pick: 'paper' });
      rps.play(state, 1, { pick: 'rock' });
    }
    expect(rps.winner(state)).toBe(0);
  });

  it('Tic-Tac-Toe: first to two rounds, taking turns to start, five rounds at most', () => {
    const state = ttt.start(0, []);
    const round = (cells: number[]) => cells.forEach((cell) => ttt.play(state, state.turn, { cell, round: state.rounds }));
    expect(() => ttt.play(state, 1, { cell: 0, round: 0 })).toThrow('not your turn');
    expect(() => ttt.play(state, 0, { cell: 9, round: 0 })).toThrow();
    round([0, 3]);
    expect(() => ttt.play(state, 0, { cell: 3, round: 0 })).toThrow('taken');
    round([1, 4, 2]);
    expect(state).toMatchObject({ wins: [1, 0], rounds: 1, turn: 1, first: 1, before: { line: [0, 1, 2] } });
    expect(() => ttt.play(state, 1, { cell: 5, round: 0 })).toThrow('That round is over');
    expect(ttt.winner(state)).toBe(null);
    round([8, 0, 7, 1, 3, 2]); // the second player lines up the top row
    expect(state.wins).toEqual([2, 0]);
    expect(ttt.winner(state)).toBe(0);
    expect(state.line).toEqual([0, 1, 2]);

    const draw = [0, 1, 2, 4, 3, 5, 7, 6, 8];
    const even = ttt.start(1, []);
    for (let i = 0; i < 5; i++) {
      expect(ttt.winner(even)).toBe(null);
      draw.forEach((cell) => ttt.play(even, even.turn, { cell, round: i }));
    }
    expect(even).toMatchObject({ wins: [0, 0], rounds: 5 });
    expect(ttt.winner(even)).toBe('tie');
    expect(lineIn([0, 0, 0, 0, 1, 1, 0, 1, 1])).toEqual([0, 1, 2, 3, 6]);
  });

  it('Four in a Row: discs stack, turns alternate, and every direction wins', () => {
    const play = (columns: number[]) => {
      const state = four.start(0, []);
      columns.forEach((column, i) => four.play(state, (i % 2) as 0 | 1, { column }));
      return state;
    };
    expect(play([3]).cells[5 * COLUMNS + 3]).toBe(0);
    expect(four.winner(play([0, 0, 1, 1, 2, 2]))).toBe(null);
    expect(four.winner(play([0, 0, 1, 1, 2, 2, 3]))).toBe(0); // across
    expect(four.winner(play([6, 0, 6, 0, 6, 0, 5, 0]))).toBe(1); // up
    expect(four.winner(play([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]))).toBe(0); // rising
    expect(four.winner(play([6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]))).toBe(0); // falling
    const state = play([0, 0, 0, 0, 0, 0]);
    expect(() => four.play(state, 0, { column: 0 })).toThrow('full');
    expect(() => four.play(state, 1, { column: 1 })).toThrow('not your turn');
    expect(() => four.play(state, 0, { column: 9 })).toThrow();
    // The last square goes in without anyone lining up four.
    const full = four.start(0, []);
    full.cells = full.cells.map((_, i) => (((i % COLUMNS) + 2 * Math.floor(i / COLUMNS)) % 4 < 2 ? 0 : 1));
    full.cells[0] = null;
    full.turn = 1;
    full.cells[1] = full.cells[COLUMNS] = 0;
    four.play(full, 1, { column: 0 });
    expect(four.winner(full)).toBe(full.line ? 1 : 'tie');
  });

  it('Dots and Boxes: closing a box scores and gives another go', () => {
    const state = boxes.start(0, []);
    const [top, bottom, left, right] = linesAround(5);
    expect([top, bottom]).toEqual([5, 5 + SIDE]);
    expect(left).toBeGreaterThanOrEqual(FLAT);
    boxes.play(state, 0, { line: top });
    boxes.play(state, 1, { line: bottom });
    expect(() => boxes.play(state, 0, { line: bottom })).toThrow('already drawn');
    boxes.play(state, 0, { line: left });
    boxes.play(state, 1, { line: right });
    expect(state.boxes[5]).toBe(1);
    expect(state.turn).toBe(1);
    while (boxes.winner(state) === null) boxes.play(state, state.turn, { line: state.lines.indexOf(null) });
    expect(state.lines).not.toContain(null);
    expect(state.boxes).not.toContain(null);
  });

  it('Face Race: twelve finds, never the same face twice running, quickest total wins', () => {
    const state = race.start(0, family);
    expect(state.finds).toHaveLength(FINDS);
    state.finds.forEach((find, i) => expect(find.target).not.toBe(state.finds[i - 1]?.target));
    race.play(state, 1, { ms: 15000, misses: 0 });
    expect(race.winner(state)).toBe(null);
    race.play(state, 0, { ms: 14000, misses: 1 });
    expect(race.winner(state)).toBe(1);
    expect(() => race.play(state, 0, { ms: 9000, misses: 0 })).toThrow('already');
    expect(() => race.start(0, family.slice(0, 5))).toThrow('at least 6');
    expect(race.start(0, family.slice(0, 7)).people).toHaveLength(6);
  });
});

describe('who each game needs', () => {
  const ctx = (settings: any, now = 0, ids = ['a', 'b', 'c', 'd']): Ctx => ({ now, settings, people: family, players: ids.map((id) => ({ id, name: id, online: true })) });

  it("Who's Most Likely To: whoever hasn't voted, then everyone until the crowning", () => {
    const c = ctx(mostLikely.defaultSettings);
    const state = mostLikely.start(c);
    expect(mostLikely.needs!(state, c)).toHaveLength(4); // the opening
    state.deadline = c.now;
    mostLikely.tick!(state, c);
    mostLikely.act(state, 'a', { type: 'vote', personId: state.lineup[0].id }, c);
    expect(mostLikely.needs!(state, c)).toEqual(['b', 'c', 'd']);
    for (const id of ['b', 'c', 'd']) mostLikely.act(state, id, { type: 'vote', personId: state.lineup[0].id }, c);
    expect(mostLikely.needs!(state, c)).toHaveLength(4);
    expect(mostLikely.needs!(state, { ...c, now: CROWN_AT_MS + 5000 })).toEqual([]);
  });

  it('Sketch and Guess: the artist, then their team, then the artist and the others for a steal', () => {
    const c = ctx(sketch.defaultSettings);
    const state = sketch.start(c);
    expect(sketch.needs!(state, c)).toEqual([]);
    sketch.act(state, 'a', { type: 'go' }, c);
    expect(sketch.needs!(state, c)).toEqual([state.drawer]);
    sketch.act(state, state.drawer!, { type: 'pick', index: 0 }, c);
    const team = (own: boolean) => ['a', 'b', 'c', 'd'].filter((id) => (state.teams[id] === state.turn) === own);
    expect(sketch.needs!(state, c)).toEqual(team(true));
    sketch.act(state, state.drawer!, { type: 'giveUp' }, c);
    expect(state.phase).toBe('steal');
    // The artist stays too: they say whether the other team got it.
    const artist = state.drawer;
    expect(sketch.needs!(state, c)).toEqual(['a', 'b', 'c', 'd'].filter((id) => id === artist || state.teams[id] !== state.turn));
  });

  it('Family Fibs: everyone but the subject, until they have written and voted', () => {
    const c = ctx({ rounds: null }, 0, ['a', 'b', 'c']);
    const state = fibs.start(c);
    const confess = (id: string) => fibs.act(state, id, { type: 'confess', questionId: state.offers[id][0], text: `truth ${id}` }, c);
    confess('a');
    expect(fibs.needs!(state, c)).toEqual(['b', 'c']);
    confess('b');
    confess('c');
    const subject = state.subjects[0];
    const others = ['a', 'b', 'c'].filter((id) => id !== subject);
    expect(fibs.needs!(state, c)).toEqual(others);
    fibs.act(state, others[0], { type: 'fib', text: 'something else' }, c);
    expect(fibs.needs!(state, c)).toEqual([others[1]]);
    fibs.act(state, others[1], { type: 'fib', text: 'another thing' }, c);
    // The answers are sorted for a moment before the vote, and nobody should wander off in it.
    expect(fibs.needs!(state, c)).toEqual(others);
    fibs.act(state, others[0], { type: 'sorted', key: state.sort!.key, groups: [] }, c);
    for (const id of others) fibs.act(state, id, { type: 'vote', optionId: state.options.find((o) => o.truth)!.id }, c);
    expect(fibs.needs!(state, c)).toHaveLength(3);
    expect(fibs.needs!(state, { ...c, now: state.deadline! - 1000 })).toEqual([]);
  });

  it('Family Bingo: only cards with a face to stamp, and everyone when someone shouts', () => {
    const c = ctx({ ...bingo.defaultSettings, assist: false }, 0, ['a', 'b']);
    const state = bingo.start(c);
    expect(bingo.needs!(state, c)).toEqual([]);
    while (!bingo.needs!(state, c).includes('a')) bingo.tick!(state, c);
    const square = state.cards.a.cells.indexOf(state.order.slice(0, state.called).find((p) => state.cards.a.cells.includes(p.id))!.id);
    bingo.act(state, 'a', { type: 'mark', square }, c);
    expect(bingo.needs!(state, c)).not.toContain('a');
    state.hold = { closeAt: 1000 };
    expect(bingo.needs!(state, c)).toEqual(['a', 'b']);
  });

  it('Drawing Telephone: whoever still has a step to do', () => {
    const c = ctx(telephone.defaultSettings, 0, ['a', 'b', 'c']);
    const state = telephone.start(c);
    expect(telephone.needs!(state, c).sort()).toEqual(['a', 'b', 'c']);
    telephone.act(state, 'a', { type: 'open' }, c);
    telephone.act(state, 'a', { type: 'submit', text: 'a cat' }, c);
    expect(telephone.needs!(state, c).sort()).toEqual(['b', 'c']);
  });
});

describe('challenges', () => {
  setUpDatabase();

  const mini = async (code: string, token: string, json: Record<string, unknown>) => {
    const response = await call(`/mini/${code}`, { method: 'POST', player: token, json });
    const body = await response.json();
    return { status: response.status, error: body.error as string, mini: body.mini as MiniView };
  };
  const look = async (code: string, token: string, id: string) => (await (await call(`/mini/${code}?id=${id}`, { player: token })).json()).mini as MiniView;
  const act = async (code: string, token: string | null, json: Record<string, unknown>) => (await call(`/play/${code}`, { method: 'POST', player: token, json })).json();
  const see = async (code: string, token: string | null) => (await (await call(`/play/${code}`, { player: token })).json()).room as GameView;

  /** Ann (whose phone Kid shares), Bo and Cy, in the example game. */
  async function table() {
    env.GAMES_DEMO = '1';
    const { code, token: ann } = await (await call('/play', { method: 'POST', json: { kind: 'demo' } })).json();
    await act(code, ann, { type: 'join', name: 'Ann' });
    await act(code, ann, { type: 'join', name: 'Kid' });
    const { token: bo } = await act(code, null, { type: 'join', name: 'Bo' });
    const { token: cy, room } = await act(code, null, { type: 'join', name: 'Cy' });
    for (const token of [ann, bo, cy]) await see(code, token);
    const [annId, kidId, boId, cyId] = room.players.map((p: any) => p.id) as string[];
    return { code, ann, bo, cy, annId, kidId, boId, cyId };
  }

  it('is asked, accepted and played, and only the two of them can see or touch it', async () => {
    const { code, ann, bo, cy, annId, boId } = await table();
    const asked = await mini(code, ann, { type: 'challenge', as: annId, to: boId, kind: 'four' });
    const { id } = asked.mini.info;
    expect(asked.mini).toMatchObject({ info: { stage: 'asked', waiting: [boId] }, game: null });
    expect((await see(code, bo)).minis!.duels).toMatchObject([{ id, stage: 'asked' }]);
    expect((await see(code, cy)).minis!.duels).toEqual([]);
    expect((await see(code, null)).minis).toBe(null);
    expect((await mini(code, ann, { type: 'accept', id })).status).toBe(403);
    expect((await mini(code, bo, { type: 'accept', id })).mini.info).toMatchObject({ stage: 'playing', closed: [annId] });
    expect((await call(`/mini/${code}?id=${id}`, { player: cy })).status).toBe(403);
    expect((await call(`/mini/${code}?id=${id}`)).status).toBe(403);
    expect((await call(`/mini/${code}?id=${id}`, { cookie: null, player: ann })).status).toBe(401);
    expect((await see(code, cy)).minis!.busy.sort()).toEqual([annId, boId].sort());

    const [first] = (await look(code, ann, id)).info.waiting;
    const [token, other] = first === annId ? [ann, bo] : [bo, ann];
    expect((await mini(code, other, { type: 'play', id, as: first, move: { column: 0 } })).status).toBe(403);
    expect((await mini(code, token, { type: 'play', id, as: first, move: { column: 0 } })).mini.game.last).toBe(35);
  });

  it('says who is away, and why, as the family game calls people back', async () => {
    const { code, ann, bo, annId, kidId, boId } = await table();
    const { id } = (await mini(code, ann, { type: 'challenge', as: annId, to: boId, kind: 'boxes' })).mini.info;
    await mini(code, bo, { type: 'accept', id });
    expect((await look(code, bo, id)).away).toEqual({ [annId]: 'closed' });
    await mini(code, ann, { type: 'open', id });
    expect(await look(code, bo, id)).toMatchObject({ away: {}, needed: false });

    await act(code, ann, { type: 'start' });
    // Their phones put it away. Opening it again anyway is up to them.
    for (const token of [ann, bo]) await mini(code, token, { type: 'close', id });
    expect(await look(code, bo, id)).toMatchObject({ away: { [annId]: 'needed', [boId]: 'needed' }, needed: true });
    await mini(code, ann, { type: 'open', id });
    expect(await look(code, bo, id)).toMatchObject({ away: { [boId]: 'needed' }, needed: true });
    await mini(code, ann, { type: 'close', id });
    await act(code, bo, { type: 'act', action: { type: 'pick', number: 2 } });
    await mini(code, bo, { type: 'open', id });
    expect(await look(code, bo, id)).toMatchObject({ away: { [annId]: 'needed' }, needed: false });
    // Ann's phone is still wanted while Kid, who shares it, has yet to pick.
    await act(code, ann, { type: 'act', as: annId, action: { type: 'pick', number: 3 } });
    expect((await look(code, ann, id)).needed).toBe(true);
    await act(code, ann, { type: 'act', as: kidId, action: { type: 'pick', number: 3 } });
    expect((await look(code, ann, id)).needed).toBe(false);
    // Nothing is needed while the family game is paused.
    await act(code, ann, { type: 'pause' });
    expect((await see(code, ann)).minis!.needed).toEqual([]);
  });

  it('can be turned down or taken back, one at a time, and not while busy', async () => {
    const { code, ann, bo, cy, annId, boId, cyId } = await table();
    const first = (await mini(code, ann, { type: 'challenge', as: annId, to: boId, kind: 'rps' })).mini.info.id;
    await mini(code, bo, { type: 'decline', id: first });
    expect((await see(code, ann)).minis!.duels).toMatchObject([{ id: first, stage: 'declined' }]);
    expect((await see(code, bo)).minis!.duels).toEqual([]);
    await mini(code, ann, { type: 'dismiss', id: first });
    expect((await see(code, ann)).minis!.duels).toEqual([]);

    const second = (await mini(code, ann, { type: 'challenge', as: annId, to: boId, kind: 'rps' })).mini.info.id;
    const third = (await mini(code, ann, { type: 'challenge', as: annId, to: cyId, kind: 'rps' })).mini.info.id;
    expect((await mini(code, bo, { type: 'accept', id: second })).status).toBe(404);
    await mini(code, cy, { type: 'accept', id: third });
    expect((await mini(code, bo, { type: 'challenge', as: boId, to: cyId, kind: 'rps' })).error).toBe('Cy is in another mini game. Try again in a bit.');
    expect((await mini(code, ann, { type: 'challenge', as: annId, to: boId, kind: 'rps' })).error).toBe("Ann, finish the mini game you're in first.");
    expect((await mini(code, bo, { type: 'challenge', as: annId, to: boId, kind: 'rps' })).status).toBe(403);
    expect((await mini(code, bo, { type: 'challenge', as: boId, to: boId, kind: 'rps' })).status).toBe(409);
    expect((await mini(code, bo, { type: 'challenge', as: boId, to: annId, kind: 'constructor' })).status).toBe(400);
  });

  it('starts at once when both ask for the same thing, or share a phone', async () => {
    const { code, ann, bo, annId, kidId, boId } = await table();
    await mini(code, ann, { type: 'challenge', as: annId, to: boId, kind: 'rps' });
    const both = await mini(code, bo, { type: 'challenge', as: boId, to: annId, kind: 'rps' });
    expect(both.mini.info).toMatchObject({ stage: 'playing', players: [annId, boId] });
    await mini(code, bo, { type: 'quit', id: both.mini.info.id });
    expect((await see(code, ann)).minis!.duels).toMatchObject([{ stage: 'over', quitBy: boId, winner: null }]);
    const shared = await mini(code, ann, { type: 'challenge', as: annId, to: kidId, kind: 'rps' });
    expect(shared.mini.info).toMatchObject({ stage: 'playing', closed: [] });
  });

  it('keeps both picks when they land together, counts wins, and goes once both have seen the result', async () => {
    const { code, ann, bo, annId, boId } = await table();
    const { id } = (await mini(code, ann, { type: 'challenge', as: annId, to: boId, kind: 'rps' })).mini.info;
    await mini(code, bo, { type: 'accept', id });
    for (let i = 0; i < 3; i++) {
      await Promise.all([
        mini(code, ann, { type: 'play', id, as: annId, move: { pick: 'rock' } }),
        mini(code, bo, { type: 'play', id, as: boId, move: { pick: 'scissors' } }),
      ]);
    }
    expect(await look(code, bo, id)).toMatchObject({ info: { stage: 'over', winner: annId, waiting: [] }, tally: { [annId]: 1, [boId]: 0 } });
    expect((await mini(code, ann, { type: 'play', id, as: annId, move: { pick: 'rock' } })).error).toBe('That mini game is over.');
    await mini(code, ann, { type: 'dismiss', id });
    expect((await see(code, ann)).minis!.duels).toEqual([]);
    expect((await see(code, bo)).minis!.duels).toHaveLength(1);
    await mini(code, bo, { type: 'dismiss', id });
    expect((await see(code, bo)).minis!.duels).toEqual([]);
  });

  it('goes when someone leaves the family game, and frees whoever is left', async () => {
    const { code, ann, bo, annId, boId, cyId } = await table();
    const { id } = (await mini(code, ann, { type: 'challenge', as: annId, to: boId, kind: 'rps' })).mini.info;
    await mini(code, bo, { type: 'accept', id });
    await act(code, bo, { type: 'leave' });
    expect((await see(code, ann)).minis).toMatchObject({ duels: [], busy: [] });
    expect((await mini(code, ann, { type: 'challenge', as: annId, to: cyId, kind: 'four' })).status).toBe(200);
  });

  it('deals Face Race from the family photos', async () => {
    const { code, ann, annId, kidId } = await table();
    expect((await mini(code, ann, { type: 'challenge', as: annId, to: kidId, kind: 'race' })).error).toBe('Face Race needs at least 6 family photos with names.');
    await addPeople(9);
    expect((await mini(code, ann, { type: 'challenge', as: annId, to: kidId, kind: 'race' })).mini.game.people).toHaveLength(9);
  });

  it('works inside Guess Who, which needs the captain, then the team that answers', async () => {
    const { code, first, second } = await startGame();
    const [asker, answerer] = [(await first.sees()).me!.id, (await second.sees()).me!.id];
    expect((await first.sees()).minis!.needed).toEqual([asker]);
    const { id } = (await mini(code, first.token, { type: 'challenge', as: asker, to: answerer, kind: 'four' })).mini.info;
    expect((await second.sees()).minis!.duels).toMatchObject([{ id, stage: 'asked' }]);
    await first.does('ask', { text: 'Glasses?' });
    expect((await second.sees()).minis!.needed).toEqual([answerer]);
    await second.does('answer', { yes: true });
    expect((await mini(code, second.token, { type: 'accept', id })).mini).toMatchObject({ needed: false, away: { [asker]: 'needed' } });
  });

  describe('without a family game', () => {
    const lounge = async (ids: string) => (await (await call('/mini/MINI', { player: ids })).json()).lounge as LoungeView;
    const guest = (name: string) => encodeURIComponent(`guest:${name}`);

    it('lets anyone challenge anyone in the family, here or not', async () => {
      await addPeople(3);
      const { people } = await (await call('/people')).json();
      const [a, b, c] = people.map((p: any) => p.id) as string[];
      expect((await call('/mini/MINI', { cookie: null, player: a })).status).toBe(401);
      expect(await lounge('nobody')).toMatchObject({ mine: [], minis: null });
      expect((await mini('MINI', 'nobody', { type: 'challenge', as: a, to: b, kind: 'rps' })).status).toBe(403);
      expect((await lounge(a)).players.map((p) => p.online)).toEqual([true, false, false]);

      const { id } = (await mini('MINI', a, { type: 'challenge', as: a, to: b, kind: 'four' })).mini.info;
      expect((await lounge(c)).minis!.duels).toEqual([]);
      expect((await lounge(b)).minis).toMatchObject({ needed: [], duels: [{ id, stage: 'asked' }] });
      expect((await mini('MINI', b, { type: 'accept', id })).mini).toMatchObject({ info: { stage: 'playing' }, needed: false });
      expect((await lounge(c)).minis!.busy.sort()).toEqual([a, b].sort());
      expect((await call(`/mini/MINI?id=${id}`, { player: c })).status).toBe(403);
      // It isn't a running game: it doesn't show on the TV or use up a place.
      expect((await (await call('/play')).json()).games).toEqual([]);

      // Left alone for hours, it no longer keeps them from playing someone else.
      await database.prepare('UPDATE duels SET updated_at = updated_at - ?').bind(3 * 60 * 60 * 1000).run();
      expect((await lounge(c)).minis!.busy).toEqual([]);
      expect((await mini('MINI', c, { type: 'challenge', as: c, to: a, kind: 'four' })).status).toBe(200);
    });

    it('has guests and shared phones', async () => {
      await addPeople(1);
      const [a] = (await (await call('/people')).json()).people.map((p: any) => p.id) as string[];
      const both = `${a},${guest('Zoë, Jr')}`;
      expect(await lounge(both)).toMatchObject({ mine: [a, 'guest:Zoë, Jr'], players: [{ id: a }, { name: 'Zoë, Jr', person: null, online: true }] });
      expect((await mini('MINI', both, { type: 'challenge', as: a, to: 'guest:Zoë, Jr', kind: 'rps' })).mini.info).toMatchObject({ stage: 'playing', closed: [] });
      expect((await lounge(guest(' '))).mine).toEqual([]);
    });

    it('says who has gone off to a family game', async () => {
      await addPeople(2);
      const [a, b] = (await (await call('/people')).json()).people.map((p: any) => p.id) as string[];
      const { id } = (await mini('MINI', a, { type: 'challenge', as: a, to: b, kind: 'four' })).mini.info;
      env.GAMES_DEMO = '1';
      const { code } = await (await call('/play', { method: 'POST', json: { kind: 'demo' } })).json();
      const { token } = await act(code, null, { type: 'join', personId: b });
      await see(code, token);
      expect((await lounge(a)).playing).toEqual([b]);
      expect((await look('MINI', a, id)).away).toEqual({ [b]: 'playing' });
    });
  });
});
