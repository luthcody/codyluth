import assert from 'node:assert/strict';
import { it } from 'vitest';
import game from '../lib/games/most-likely';
import { landingOrder, REVEAL_MS } from '../lib/games/most-likely/types';

it('keeps votes secret until the reveal, and moves on by itself', () => {
  const people = Array.from({length: 20}, (_, i) => ({ id: 'p'+i, name: 'P'+i, focus: {x:50,y:30,zoom:1} }));
  const players = ['a','b','c'].map(id => ({ id, name: id.toUpperCase(), online: true }));
  const settings = game.cleanSettings!({ rounds: 5, seconds: 20, bogus: 1, lineup: ['p1','p1','p2','p3', 5] }, game.defaultSettings!);
  assert.deepEqual(settings.lineup, ['p1','p2','p3']);
  let now = 1000;
  const ctx = (extra = {}) => ({ now, players, settings, people: [], ...extra });
  const s = game.start(ctx({ people }));
  assert.equal(s.lineup.length, 3); assert.equal(s.round, 1);
  // secret until reveal
  game.act(s, 'a', { type: 'vote', personId: 'p1' }, ctx());
  let tv = game.view(s, [], ctx());
  assert.deepEqual(tv.voted, ['a']); assert.deepEqual(tv.myVotes, {}); assert.equal(tv.result, null);
  assert.ok(!JSON.stringify(tv).includes('"p1":') );
  assert.deepEqual(game.view(s, ['a'], ctx()).myVotes, { a: 'p1' });
  assert.deepEqual(game.view(s, ['b'], ctx()).myVotes, {});
  assert.throws(() => game.act(s, 'b', { type: 'vote', personId: 'p9' }, ctx()));
  game.act(s, 'a', { type: 'vote', personId: 'p2' }, ctx()); // change
  game.act(s, 'b', { type: 'vote', personId: 'p2' }, ctx());
  assert.equal(s.phase, 'ask');
  game.act(s, 'c', { type: 'vote', personId: 'p3' }, ctx());
  assert.equal(s.phase, 'reveal');
  tv = game.view(s, [], ctx());
  assert.deepEqual(tv.result!.winners, ['p2']); assert.deepEqual(tv.result!.agreed.sort(), ['a','b']);
  assert.equal(landingOrder(tv.result!).length, 3);
  assert.equal(landingOrder(tv.result!)[2].personId, 'p2');
  assert.throws(() => game.act(s, 'a', { type: 'vote', personId: 'p1' }, ctx()));
  // auto next
  now += REVEAL_MS + 1; assert.ok(game.due!(s)! <= now); game.tick!(s, ctx());
  assert.equal(s.phase, 'ask'); assert.equal(s.round, 2);
  // timer with no votes waits
  now += 21000; game.tick!(s, ctx()); assert.equal(s.phase, 'ask'); assert.equal(game.due!(s), null);
  game.act(s, 'a', { type: 'vote', personId: 'p1' }, ctx()); assert.ok(game.due!(s));
  now += 41000; game.tick!(s, ctx()); assert.equal(s.phase, "reveal");
  // master
  assert.throws(() => game.master!(s, { type: 'skip' }, ctx()));
  game.master!(s, { type: 'next' }, ctx()); assert.equal(s.round, 3);
  const q = s.question!.text; game.master!(s, { type: 'skip' }, ctx()); assert.equal(s.round, 3); assert.notEqual(s.question!.text, q);
  assert.throws(() => game.master!(s, { type: 'count' }, ctx()));
  // write-in
  game.act(s, 'b', { type: 'write', text: "Who's most likely to  eat glue?? " }, ctx());
  assert.ok(s.deck.slice(0, 2).some(d => d.text === 'eat glue' && d.by === 'B'));
  assert.equal(game.view(s, ['b'], ctx()).myWriteIns, 1); assert.equal(game.view(s, [], ctx()).writeIns, 1);
  assert.ok(!JSON.stringify(game.view(s, [], ctx())).includes('eat glue'));
  assert.throws(() => game.act(s, 'a', { type: 'write', text: 'eat glue' }, ctx()));
  game.act(s, 'a', { type: 'write', text: 'nap now' }, ctx());
  assert.throws(() => game.act(s, 'a', { type: 'write', text: 'third one here' }, ctx()), /room/);
  // offline player doesn't hold up; leaver's vote dropped
  players[2].online = false;
  game.act(s, 'a', { type: 'vote', personId: 'p1' }, ctx()); game.act(s, 'b', { type: 'vote', personId: 'p3' }, ctx());
  assert.equal(s.phase, 'reveal'); assert.equal(game.view(s, [], ctx()).result!.winners.length, 2);
  // finish
  for (let i = 0; i < 6 && s.phase !== 'awards'; i++) { if (s.phase === 'reveal') game.master!(s, { type: 'next' }, ctx()); else { game.act(s, 'a', { type: 'vote', personId: 'p1' }, ctx()); game.act(s, 'b', { type: 'vote', personId: 'p1' }, ctx()); } }
  assert.equal(s.phase, 'awards'); assert.ok(game.isOver!(s)); assert.equal(s.history.length, 5);
  const end = game.view(s, [], ctx()); assert.ok(end.awards.length >= 2); console.log(end.awards);
  // anonymous
  const anon = game.start({ now, players, settings: { ...settings, showVoters: false }, people });
  players[2].online = true;
  for (const p of ['a','b','c']) game.act(anon, p, { type: 'vote', personId: 'p1' }, ctx());
  const av = game.view(anon, ['c'], ctx());
  assert.deepEqual(av.result!.tally[0].voters, []); assert.deepEqual(av.result!.agreed, ['c']); assert.deepEqual(av.scores, { c: 1 });
  assert.deepEqual(game.view(anon, [], ctx()).scores, {});
  // random lineup of 9 from 20
  assert.equal(game.start({ now, players, settings: game.defaultSettings!, people }).lineup.length, 9);
  assert.throws(() => game.start({ now, players, settings, people: people.slice(0, 2) }));
  console.log('all rules checks passed');
});
