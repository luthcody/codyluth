import assert from 'node:assert/strict';
import { expect, it, test } from 'vitest';
import type { GameView } from '../lib/games/kit/types';
import telephone, { drawingsOf, plain, stepsFor } from '../lib/games/telephone';
import { cleanDrawing } from '../lib/games/telephone/drawings';
import { DRAWING_MS, GRACE_MS, IDLE_LIMIT_MS, RESULT_MS, Settings, State, TEXT_MS, VOTE_MS, lookLimit } from '../lib/games/telephone/types';
import { dealIdeas, usable } from '../lib/games/telephone/ideas';
import { IDEAS } from '../lib/games/telephone/prompts';
import { call, database, setUpDatabase } from './helpers';

const settings: Settings = { seconds: 20, steps: 5 };
const people = ['Ann', 'Ben', 'Cat', 'Dan'].map((name, i) => ({ id: `p${i + 1}`, name, online: true }));
const at = (now: number, who = people) => ({ now, players: who, settings, people: [] });

/** A game of `count` players with the chains travelling p1 -> p2 -> p3 ... */
function game(count = 3) {
  const who = people.slice(0, count);
  const state = telephone.start(at(0, who));
  // Put the shuffled order back in join order, so the tests know who gets what.
  state.order = who.map((player) => player.id);
  state.chains.forEach((chain, i) => Object.assign(chain, { owner: who[i].id, ownerName: who[i].name }));
  who.forEach((player, i) => (state.tasks[player.id].chain = i));
  return { state, who };
}

/** Everyone with something to do looks at it and sends it. */
function everyone(state: State, who: typeof people, now: number, text = (id: string) => `${id} step ${state.step}`) {
  const step = state.step;
  for (const { id } of who) {
    if (state.step !== step || state.phase !== 'play') break;
    const task = state.tasks[id];
    if (!task || task.done) continue;
    telephone.act(state, id, { type: 'open' }, at(now, who));
    telephone.act(state, id, task.kind === 'draw' ? { type: 'submit', strokes: 3 } : { type: 'submit', text: text(id) }, at(now + 1000, who));
  }
}

test('a chain is never longer than the number of players and ends on a guess', () => {
  assert.equal(stepsFor(3, 5), 3);
  assert.equal(stepsFor(4, 5), 3);
  assert.equal(stepsFor(5, 5), 5);
  assert.equal(stepsFor(8, 5), 5);
  assert.equal(stepsFor(8, 7), 7);
  assert.equal(stepsFor(16, 3), 3);
});

test('everyone writes, then draws the next person\'s words, then guesses a drawing', () => {
  const { state, who } = game();
  assert.equal(state.steps, 3);
  assert.deepEqual(Object.values(state.tasks).map((task) => task.kind), ['write', 'write', 'write']);
  everyone(state, who, 0);
  assert.equal(state.step, 1);
  // p1's words went to p2, p2's to p3 and p3's to p1.
  assert.deepEqual(who.map(({ id }) => state.tasks[id].chain), [2, 0, 1]);
  assert.ok(Object.values(state.tasks).every((task) => task.kind === 'draw' && task.pen && task.sheet));
  assert.equal(Object.keys(state.pens).length, 3);
  everyone(state, who, 30000);
  assert.equal(state.step, 2);
  assert.deepEqual(who.map(({ id }) => state.tasks[id].chain), [1, 2, 0]);
  assert.ok(Object.values(state.tasks).every((task) => task.kind === 'guess'));
  everyone(state, who, 60000);
  assert.equal(state.phase, 'show');
  assert.deepEqual(state.chains[0].entries.map((entry) => [entry.by, entry.kind]), [['p1', 'text'], ['p2', 'draw'], ['p3', 'text']]);
});

test('what you were handed stays hidden until you look, and never reaches other devices', () => {
  const { state, who } = game();
  everyone(state, who, 0, (id) => `secret of ${id}`);
  const covered = telephone.view(state, ['p2'], at(1000, who));
  assert.equal(covered.tasks.p2.opened, false);
  assert.equal(covered.tasks.p2.text, null);
  assert.equal(covered.tasks.p2.pen, null);
  assert.ok(!JSON.stringify(covered).includes('secret'));

  telephone.act(state, 'p2', { type: 'open' }, at(2000, who));
  const mine = telephone.view(state, ['p2'], at(2000, who));
  assert.equal(mine.tasks.p2.text, 'secret of p1');
  assert.equal(mine.tasks.p2.from, 'Ann');
  assert.equal(mine.tasks.p2.pen, state.tasks.p2.pen);
  assert.equal(mine.tasks.p2.deadline, 22000);
  assert.equal(mine.status.p2, 'working');

  for (const viewers of [[], ['p3'], ['p1']]) {
    const other = telephone.view(state, viewers, at(2000, who));
    assert.ok(!JSON.stringify(other).includes('secret'));
    assert.ok(!JSON.stringify(other).includes(state.tasks.p2.pen!));
    assert.equal(other.tasks.p2, undefined);
  }
});

test('each person has their own clock, which starts when they look', () => {
  const { state, who } = game();
  telephone.act(state, 'p1', { type: 'open' }, at(0, who));
  // p2 and p3 share a phone: p3 only gets it 25 seconds in, and still has the full 20 seconds.
  telephone.act(state, 'p2', { type: 'open' }, at(1000, who));
  telephone.act(state, 'p2', { type: 'submit', text: 'a cat' }, at(15000, who));
  telephone.act(state, 'p3', { type: 'open' }, at(25000, who));
  assert.equal(state.tasks.p3.deadline, 45000);
  // p1 never sent anything: the game writes for them once their time and a little grace are up.
  assert.equal(telephone.due!(state), 20000 + GRACE_MS);
  telephone.tick!(state, at(20000 + GRACE_MS, who));
  assert.equal(state.chains[0].entries[0].auto, true);
  assert.ok(state.chains[0].entries[0].text);
  assert.equal(state.step, 0);
  telephone.act(state, 'p3', { type: 'submit', text: 'a dog' }, at(44000, who));
  assert.equal(state.step, 1);
});

test('someone who never looks is waited for once, then only briefly', () => {
  const { state, who } = game();
  everyone(state, who.slice(0, 2), 0);
  assert.equal(telephone.due!(state), lookLimit(20));
  telephone.tick!(state, at(lookLimit(20), who));
  assert.equal(state.step, 1);
  assert.deepEqual(state.idle, ['p3']);
  assert.equal(state.tasks.p3.limit, lookLimit(20) + IDLE_LIMIT_MS);
  // They come back: full patience again from the next step.
  telephone.act(state, 'p3', { type: 'open' }, at(lookLimit(20) + 1000, who));
  assert.deepEqual(state.idle, []);
});

test('a missed drawing is left out, and the next person carries on from the last real step', () => {
  const { state, who } = game(4);
  assert.equal(state.steps, 3);
  everyone(state, who, 0);
  // p2 runs out of time with an empty pad.
  telephone.act(state, 'p2', { type: 'open' }, at(1000, who));
  telephone.act(state, 'p2', { type: 'submit', strokes: 0, timeUp: true }, at(21000, who));
  assert.throws(() => telephone.act(state, 'p3', { type: 'submit', strokes: 0 }, at(1000, who)), /Look at it first/);
  telephone.act(state, 'p3', { type: 'open' }, at(1000, who));
  assert.throws(() => telephone.act(state, 'p3', { type: 'submit', strokes: 0 }, at(2000, who)), /Draw something first/);
  everyone(state, who, 2000);
  assert.equal(state.step, 2);
  // Chain 0 (p1's) has no drawing, so p3 is asked to draw p1's words instead of guessing.
  assert.equal(state.tasks.p3.chain, 0);
  assert.equal(state.tasks.p3.kind, 'draw');
  assert.equal(state.tasks.p4.kind, 'guess');
});

test('the game master can stop waiting, and a player leaving does not hold things up', () => {
  const { state, who } = game();
  telephone.act(state, 'p1', { type: 'open' }, at(0, who));
  telephone.act(state, 'p1', { type: 'submit', text: 'a fish' }, at(1000, who));
  telephone.master!(state, { type: 'skip' }, at(2000, who));
  assert.equal(state.step, 1);
  assert.equal(state.chains[0].entries[0].text, 'a fish');
  assert.equal(state.chains[1].entries[0].auto, true);

  const left = who.slice(0, 2);
  everyone(state, left, 3000);
  assert.equal(state.step, 1);
  telephone.playersChanged!(state, at(4000, left));
  assert.equal(state.step, 2);
  assert.equal(state.tasks.p3, undefined);
});

/** Plays a three-player game up to the show. */
function atTheShow() {
  const { state, who } = game();
  everyone(state, who, 0, (id) => (id === 'p1' ? 'A cat in the hat!' : `${id} wrote`));
  everyone(state, who, 0);
  // Chain 0 is p1's: p3 guesses it right. The others guess wrong.
  everyone(state, who, 0, (id) => (id === 'p3' ? 'the cat in hat' : 'no idea'));
  assert.equal(state.phase, 'show');
  return { state, who };
}

/** Lets the show run to its end without anyone touching anything. Returns the game clock. */
function watchTheShow(state: State, who: typeof people) {
  let now = 0;
  for (let i = 0; i < 40 && state.phase === 'show'; i++) {
    now = telephone.due!(state)!;
    telephone.tick!(state, at(now, who));
  }
  return now;
}

test('the show reveals a chain step by step, with no vote in between', () => {
  const { state, who } = atTheShow();
  const view = telephone.view(state, [], at(1000, who));
  assert.equal(view.show!.entries.length, 1);
  assert.equal(view.show!.length, 3);
  assert.equal(view.show!.of, 3);
  assert.ok(!JSON.stringify(view).includes('the cat in hat'));
  assert.equal(telephone.due!(state), 1000 + TEXT_MS);
  telephone.tick!(state, at(1000 + TEXT_MS, who));
  assert.equal(state.show!.shown, 2);
  assert.equal(telephone.due!(state), 1000 + TEXT_MS + DRAWING_MS);
  telephone.tick!(state, at(20000, who));
  telephone.tick!(state, at(30000, who));
  // The phrase made it to the end: 50 each. Then straight on to the next chain.
  assert.equal(state.show!.stage, 'result');
  assert.equal(state.show!.until, 30000 + RESULT_MS);
  assert.equal(state.chains[0].survived, true);
  assert.deepEqual(state.points, { p1: 50, p2: 50, p3: 50 });
  assert.throws(() => telephone.act(state, 'p1', { type: 'pick', sheet: state.chains[0].entries[1].sheet }, at(31000, who)), /vote is over/);
  telephone.tick!(state, at(30000 + RESULT_MS, who));
  assert.equal(state.show!.chain, 1);
  assert.equal(state.show!.stage, 'reveal');
});

test('after the last chain everyone picks the best drawings of the whole game', () => {
  const { state, who } = atTheShow();
  const now = watchTheShow(state, who);
  assert.equal(state.phase, 'vote');
  assert.equal(telephone.due!(state), now + VOTE_MS);
  // Three drawings: p2 drew for chain 0, p3 for chain 1, p1 for chain 2.
  const sheets = Object.fromEntries(drawingsOf(state).map((drawing) => [drawing.by, drawing.sheet]));
  let view = telephone.view(state, ['p1'], at(now, who));
  assert.equal(view.vote!.drawings.length, 3);
  assert.equal(view.vote!.most, 3);
  assert.equal(view.vote!.drawings[0].prompt, 'A cat in the hat!');
  assert.deepEqual(telephone.needs!(state, at(now, who)), ['p1', 'p2', 'p3']);

  assert.throws(() => telephone.act(state, 'p1', { type: 'pick', sheet: sheets.p1 }, at(now, who)), /your own/);
  assert.throws(() => telephone.act(state, 'p1', { type: 'pick', sheet: 'nope' }, at(now, who)), /Pick one/);
  assert.throws(() => telephone.act(state, 'p1', { type: 'voted' }, at(now, who)), /Pick a drawing first/);
  telephone.act(state, 'p1', { type: 'pick', sheet: sheets.p2 }, at(now, who));
  telephone.act(state, 'p1', { type: 'pick', sheet: sheets.p3 }, at(now, who));
  // Only two of the three are not p1's own, so that's all p1 may pick.
  telephone.act(state, 'p1', { type: 'pick', sheet: sheets.p3 }, at(now, who)); // taken back
  telephone.act(state, 'p1', { type: 'voted' }, at(now, who));
  view = telephone.view(state, ['p1'], at(now, who));
  assert.deepEqual(view.vote!.myPicks, { p1: [sheets.p2] });
  assert.deepEqual(view.vote!.done, ['p1']);
  assert.ok(view.vote!.drawings.every((drawing) => drawing.votes === 0)); // nothing shows until the count
  assert.deepEqual(telephone.view(state, [], at(now, who)).vote!.myPicks, {});
  assert.deepEqual(telephone.needs!(state, at(now, who)), ['p2', 'p3']);

  telephone.act(state, 'p2', { type: 'pick', sheet: sheets.p3 }, at(now, who));
  telephone.act(state, 'p2', { type: 'voted' }, at(now, who));
  telephone.act(state, 'p3', { type: 'pick', sheet: sheets.p2 }, at(now, who));
  telephone.act(state, 'p3', { type: 'pick', sheet: sheets.p1 }, at(now, who));
  assert.equal(state.phase, 'vote');
  telephone.act(state, 'p3', { type: 'voted' }, at(now, who));

  // p2's drawing got two picks: first. p3's and p1's got one each: joint second.
  assert.equal(state.phase, 'done');
  assert.equal(telephone.isOver!(state), true);
  assert.equal(telephone.due!(state), null);
  assert.deepEqual(state.points, { p1: 50 + 200, p2: 50 + 300, p3: 50 + 200 });
  view = telephone.view(state, [], at(now, who));
  assert.deepEqual(view.top.map((drawing) => [drawing.by, drawing.votes, drawing.rank]), [['p2', 2, 1], ['p3', 1, 2], ['p1', 1, 2]]);
  assert.equal(view.chains.length, 3);
  assert.deepEqual(view.winners, ['p2']);
  assert.deepEqual(telephone.results!(state, at(now, who)), [
    { playerId: 'p1', points: 250, won: false },
    { playerId: 'p2', points: 350, won: true },
    { playerId: 'p3', points: 250, won: false },
  ]);
});

test('the vote ends by itself when time runs out, and only the top three places score', () => {
  const { state, who } = atTheShow();
  const now = watchTheShow(state, who);
  const sheets = Object.fromEntries(drawingsOf(state).map((drawing) => [drawing.by, drawing.sheet]));
  telephone.act(state, 'p1', { type: 'pick', sheet: sheets.p2 }, at(now, who));
  // Nobody says they're finished: picks made so far still count.
  telephone.tick!(state, at(now + VOTE_MS, who));
  assert.equal(state.phase, 'done');
  assert.deepEqual(state.points, { p1: 50, p2: 350, p3: 50 });
  assert.deepEqual(telephone.view(state, [], at(now, who)).top.map((drawing) => drawing.by), ['p2']);
});

test('with no drawings to vote on the game simply ends', () => {
  const { state, who } = game();
  everyone(state, who, 0);
  telephone.master!(state, { type: 'skip' }, at(1000, who)); // nobody draws
  telephone.master!(state, { type: 'skip' }, at(2000, who));
  assert.equal(state.phase, 'done');
  assert.deepEqual(telephone.view(state, [], at(3000, who)).top, []);
});

test('small differences do not stop a phrase from surviving', () => {
  assert.equal(plain('A Cat, in the HAT!'), plain('cat in hat'));
  assert.notEqual(plain('a cat'), plain('a dog'));
});

test('drawings from the browser are checked', () => {
  assert.equal(cleanDrawing([['s', 1, 0, 1, 10, 10, 20, 20]]), '[["s",1,0,1,10,10,20,20]]');
  assert.ok(cleanDrawing([['s', 1, 0x1ff8800, 3, 10, 10]]));
  for (const bad of [null, [], [['c']], [['u', 1]], [['s', 1, 9, 1, 10, 10]], [['s', 1, 0, 1, 10, 2000]], [['s', 1, 0, 1, 10]], 'x']) {
    assert.equal(cleanDrawing(bad), null);
  }
});

// ---- with the real database and routes

setUpDatabase();

async function realGame() {
  const { code, token } = await (await call('/play', { method: 'POST', json: { kind: 'telephone' } })).json();
  const send = async (json: Record<string, unknown>): Promise<GameView> => {
    const response = await call(`/play/${code}`, { method: 'POST', player: token, json });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body.room;
  };
  for (const name of ['Ann', 'Ben', 'Cat']) await send({ type: 'join', name });
  let room = await send({ type: 'start' });
  for (const player of room.players) {
    await send({ type: 'act', as: player.id, action: { type: 'open' } });
    room = await send({ type: 'act', as: player.id, action: { type: 'submit', text: `${player.name}'s idea` } });
  }
  const artist = room.players[0].id;
  room = await send({ type: 'act', as: artist, action: { type: 'open' } });
  return { code, send, artist, pen: room.game.tasks[artist].pen as string };
}

const picture = [['s', 1, 2, 1, 100, 100, 200, 200], ['s', 2, 0, 0, 5, 5, 6, 6]];
const save = async (json: Record<string, unknown>) => (await call('/telephone/drawing', { method: 'POST', json: { ops: picture, ...json } })).status;

it('saves a drawing for whoever holds the pen, and hands it to the next person', async () => {
  const { code, send, artist, pen } = await realGame();
  expect(await save({ code, pen: 'p0123456789abcdef' })).toBe(409);
  expect(await save({ code, pen: 'nonsense' })).toBe(400);
  expect(await save({ code, pen, ops: [['s', 'x']] })).toBe(400);
  expect(await save({ code, pen })).toBe(200);
  expect(await save({ code, pen })).toBe(200); // sent again after a bad connection

  let room = await send({ type: 'act', as: artist, action: { type: 'submit', strokes: 2 } });
  expect(await save({ code, pen })).toBe(409); // pencils down once it is sent
  for (const player of room.players.slice(1)) {
    await send({ type: 'act', as: player.id, action: { type: 'open' } });
    room = await send({ type: 'act', as: player.id, action: { type: 'submit', strokes: 1 } });
  }
  expect(room.game.step).toBe(2);
  let sheet = '';
  for (const player of room.players) {
    room = await send({ type: 'act', as: player.id, action: { type: 'open' } });
    const task = room.game.tasks[player.id];
    expect(task.kind).toBe('guess');
    const response = await call(`/telephone/drawing?sheet=${task.sheet}`);
    if (response.status === 200) {
      sheet = task.sheet;
      expect((await response.json()).ops).toEqual(picture);
    }
  }
  expect(sheet).not.toBe('');
  expect((await call('/telephone/drawing?sheet=0123456789abcdef')).status).toBe(404);
  expect((await call(`/telephone/drawing?sheet=${sheet}`, { cookie: null })).status).toBe(401);
});

// ---- ready-made ideas that don't come round again

const offered = async () => (await database.prepare("SELECT key FROM seen_texts WHERE deck = 'telephone'").all<{ key: string }>()).results.length;

it('never offers the same idea twice until every one has been offered, then starts with the oldest', async () => {
  const seen = new Set<string>();
  const rounds = Math.floor(IDEAS.length / 3);
  let first: string[] = [];
  for (let i = 0; i < rounds; i++) {
    const { ideas } = await dealIdeas('family', 3, 1000 + i);
    if (!i) first = ideas;
    expect(ideas).toHaveLength(3);
    for (const idea of ideas) {
      expect(seen.has(idea)).toBe(false);
      seen.add(idea);
    }
  }
  expect(await offered()).toBe(rounds * 3);
  const left = IDEAS.length - rounds * 3;
  const { ideas, unseenLeft } = await dealIdeas('family', 3, 9000);
  expect(unseenLeft).toBe(0);
  expect(ideas.slice(0, left).every((idea) => !seen.has(idea))).toBe(true);
  expect(ideas.slice(left).every((idea) => first.includes(idea))).toBe(true);
});

it('only hands ideas to a phone that is playing', async () => {
  const { code, token } = await (await call('/play', { method: 'POST', json: { kind: 'telephone' } })).json();
  const ask = (player: string | null, cookie?: null) => call('/telephone/ideas', { method: 'POST', json: { code }, player, cookie });
  for (const name of ['Ann', 'Ben', 'Cat']) await call(`/play/${code}`, { method: 'POST', player: token, json: { type: 'join', name } });
  expect((await ask(token)).status).toBe(403); // still in the lobby
  await call(`/play/${code}`, { method: 'POST', player: token, json: { type: 'start' } });
  expect((await ask('someone-else')).status).toBe(403);
  expect((await ask(token, null)).status).toBe(401);
  const response = await ask(token);
  expect(response.status).toBe(200);
  const { ideas } = await response.json();
  expect(ideas).toHaveLength(3);
  expect(await offered()).toBe(3);
  const again = (await (await ask(token)).json()).ideas;
  expect(again.some((idea: string) => ideas.includes(idea))).toBe(false);
});

it('keeps only new ideas that are short, kind and not already known', () => {
  const known = new Set(['a cat driving a bus']);
  expect(usable(['A Goat In A Hammock.', 'a cat driving a bus', 'a goat in a hammock', 'x', 'a drunk uncle', 'a cow with 3 legs', 42, 'an owl delivering the morning post'], known)).toEqual([
    'a goat in a hammock',
    'an owl delivering the morning post',
  ]);
});
