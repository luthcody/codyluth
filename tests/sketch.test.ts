import assert from 'node:assert/strict';
import { test } from 'vitest';
import sketch from '../lib/games/sketch';
import { inkFrom } from '../lib/games/ink';
import { cleanOps } from '../lib/games/sketch/strokes';
import { PICK_MS, REVEAL_MS, STEAL_MS, Settings, State } from '../lib/games/sketch/types';
import { WORDS } from '../lib/games/sketch/words';

const settings: Settings = { mode: 'teams', turns: 2, seconds: 60, words: 'mixed' };
const players = ['Ann', 'Ben', 'Cat', 'Dan'].map((name, i) => ({ id: `p${i + 1}`, name, online: true }));
const at = (now: number, who = players) => ({ now, players: who, settings, people: [] });

/** A game with p1 and p2 on blue, p3 and p4 on red, blue to draw first, p1 drawing. */
function drawing(): { state: State; word: string } {
  const state = sketch.start(at(0));
  state.teams = { p1: 'blue', p2: 'blue', p3: 'red', p4: 'red' };
  state.turn = 'blue';
  sketch.act(state, 'p3', { type: 'go' }, at(0));
  assert.equal(state.phase, 'pick');
  assert.equal(state.drawer, 'p1');
  sketch.act(state, 'p1', { type: 'pick', index: 1 }, at(1000));
  assert.equal(state.phase, 'draw');
  return { state, word: state.word! };
}

test('teams are dealt evenly and people can switch before the start', () => {
  const state = sketch.start(at(0));
  const blue = players.filter((player) => state.teams[player.id] === 'blue').length;
  assert.equal(blue, 2);
  sketch.act(state, 'p1', { type: 'team', team: 'red' }, at(0));
  sketch.act(state, 'p2', { type: 'team', team: 'red' }, at(0));
  sketch.act(state, 'p3', { type: 'team', team: 'red' }, at(0));
  sketch.act(state, 'p4', { type: 'team', team: 'red' }, at(0));
  assert.throws(() => sketch.act(state, 'p1', { type: 'go' }, at(0)), /at least two/);
});

test('the word only reaches the device of whoever is drawing', () => {
  const { state, word } = drawing();
  const tv = sketch.view(state, [], at(2000));
  const teammate = sketch.view(state, ['p2'], at(2000));
  const rival = sketch.view(state, ['p3', 'p4'], at(2000));
  for (const view of [tv, teammate, rival]) {
    assert.equal(view.word, null);
    assert.equal(view.pen, null);
    assert.equal(view.choices, null);
    assert.ok(!JSON.stringify(view).includes(`"${word}"`));
    assert.deepEqual(view.blanks, word.split(' ').map((part) => part.length));
  }
  const artist = sketch.view(state, ['p1'], at(2000));
  assert.equal(artist.word, word);
  assert.equal(artist.pen, state.pen);
});

test('the three words to pick from are secret too', () => {
  const state = sketch.start(at(0));
  state.teams = { p1: 'blue', p2: 'blue', p3: 'red', p4: 'red' };
  state.turn = 'blue';
  sketch.act(state, 'p1', { type: 'go' }, at(0));
  assert.equal(sketch.view(state, ['p2'], at(0)).choices, null);
  assert.equal(sketch.view(state, [], at(0)).choices, null);
  assert.equal(sketch.view(state, ['p1'], at(0)).choices!.length, 3);
  assert.throws(() => sketch.act(state, 'p2', { type: 'pick', index: 0 }, at(0)), /person drawing/);
  const before = state.choices.map((choice) => choice.word);
  sketch.act(state, 'p1', { type: 'reroll' }, at(0));
  assert.ok(state.choices.every((choice) => !before.includes(choice.word)));
  assert.throws(() => sketch.act(state, 'p1', { type: 'reroll' }, at(0)), /already/);
});

test('nobody types: the artist taps the teammate who shouted it, and faster scores more', () => {
  const { state, word } = drawing();
  assert.throws(() => sketch.act(state, 'p2', { type: 'guess', text: word }, at(2000)), /moved on/);
  assert.throws(() => sketch.act(state, 'p2', { type: 'heard', by: 'p2' }, at(5000)), /person drawing/);
  assert.throws(() => sketch.act(state, 'p1', { type: 'heard', by: 'p3' }, at(5000)), /artist's team/);
  assert.throws(() => sketch.act(state, 'p1', { type: 'heard', by: 'p1' }, at(5000)), /artist's team/);
  assert.equal(state.phase, 'draw');
  sketch.act(state, 'p1', { type: 'heard', by: 'p2' }, at(31000));
  assert.equal(state.phase, 'reveal');
  assert.equal(state.result!.outcome, 'guessed');
  assert.equal(state.result!.by, 'p2');
  assert.equal(state.scores.blue, state.stars * 100 + 50);
  assert.equal(sketch.view(state, [], at(31000)).word, word);
  // Between drawings, people sharing a phone can still move onto one team.
  sketch.act(state, 'p2', { type: 'team', team: 'red' }, at(32000));
  assert.equal(state.teams.p2, 'red');
});

test('when time runs out the other team shouts to steal, and the artist says who got it', () => {
  const { state } = drawing();
  sketch.tick!(state, at(61000));
  assert.equal(state.phase, 'steal');
  assert.equal(state.pen, null);
  assert.equal(sketch.view(state, ['p3'], at(61000)).word, null);
  assert.throws(() => sketch.act(state, 'p3', { type: 'heard', by: 'p3' }, at(62000)), /person drawing/);
  assert.throws(() => sketch.act(state, 'p1', { type: 'heard', by: 'p2' }, at(62000)), /other team/);
  sketch.act(state, 'p1', { type: 'heard', by: 'p4' }, at(63000));
  assert.equal(state.result!.outcome, 'stolen');
  assert.equal(state.result!.by, 'p4');
  assert.equal(state.scores.red, state.stars * 50);
  assert.equal(state.scores.blue, 0);
});

test('a steal nobody gets ends the turn with no points', () => {
  const { state } = drawing();
  sketch.tick!(state, at(61000));
  assert.throws(() => sketch.act(state, 'p3', { type: 'nobody' }, at(62000)), /person drawing/);
  sketch.act(state, 'p1', { type: 'nobody' }, at(62000));
  assert.equal(state.result!.outcome, 'missed');

  const second = drawing().state;
  sketch.tick!(second, at(61000));
  sketch.tick!(second, at(61000 + STEAL_MS));
  assert.equal(second.result!.outcome, 'missed');
  assert.deepEqual(second.scores, { blue: 0, red: 0 });

  // If the artist leaves, nobody is left to say who stole it.
  const third = drawing().state;
  sketch.tick!(third, at(61000));
  sketch.playersChanged!(third, at(62000, players.filter((player) => player.id !== 'p1')));
  assert.equal(third.result!.outcome, 'missed');
});

test('the game runs to the end by itself and the pencil goes round', () => {
  const state = sketch.start(at(0));
  state.teams = { p1: 'blue', p2: 'blue', p3: 'red', p4: 'red' };
  state.turn = 'blue';
  sketch.act(state, 'p1', { type: 'go' }, at(0));
  const drawers: string[] = [];
  let now = 0;
  for (let step = 0; step < 40 && state.phase !== 'done'; step++) {
    if (state.phase === 'draw') drawers.push(state.drawer!);
    now = sketch.due!(state)!;
    sketch.tick!(state, at(now));
  }
  assert.equal(state.phase, 'done');
  assert.deepEqual(drawers, ['p1', 'p3', 'p2', 'p4']);
  assert.equal(state.history.length, 4);
  assert.equal(sketch.isOver!(state), true);
  assert.equal(sketch.view(state, [], at(now)).winner, 'tie');
  assert.equal(new Set(state.history.map((round) => round.sheet)).size, 4);
  assert.ok(PICK_MS > 0 && REVEAL_MS > 0);
});

test('the leaderboard credits the guesser, the artist and the winning team', () => {
  const { state, word } = drawing();
  sketch.act(state, 'p1', { type: 'heard', by: 'p2' }, at(31000));
  const points = state.result!.points;
  state.phase = 'done';
  const rows = sketch.results!(state, at(40000));
  assert.deepEqual(rows.find((row) => row.playerId === 'p1'), { playerId: 'p1', points, won: true });
  assert.deepEqual(rows.find((row) => row.playerId === 'p2'), { playerId: 'p2', points, won: true });
  assert.deepEqual(rows.find((row) => row.playerId === 'p3'), { playerId: 'p3', points: 0, won: false });
});

test('skipping moves things on without handing out points', () => {
  const { state } = drawing();
  sketch.master!(state, { type: 'skip' }, at(5000));
  assert.equal(state.result!.outcome, 'skipped');
  assert.deepEqual(state.scores, { blue: 0, red: 0 });
  sketch.master!(state, { type: 'skip' }, at(6000));
  assert.equal(state.phase, 'pick');
  assert.equal(state.drawer, 'p3');
  sketch.master!(state, { type: 'skip' }, at(7000));
  assert.equal(state.drawer, 'p4');
  assert.equal(state.n, 2);
  assert.throws(() => sketch.master!(state, { type: 'shuffle' }, at(7000)), /before the first/);
  assert.throws(() => sketch.master!(state, { type: 'win' }, at(7000)));
});

test('people can join late and leave without breaking a turn', () => {
  const { state } = drawing();
  const more = [...players, { id: 'p5', name: 'Eve', online: true }];
  sketch.playersChanged!(state, at(3000, more));
  assert.ok(state.teams.p5);
  const gone = more.filter((player) => player.id !== 'p1');
  sketch.playersChanged!(state, at(4000, gone));
  assert.equal(state.result!.outcome, 'skipped');
  sketch.tick!(state, at(4000 + REVEAL_MS, gone));
  assert.equal(state.phase, 'pick');
  assert.ok(gone.some((player) => player.id === state.drawer));
});

test('the game master taps who got it, who stole it, or nobody', () => {
  const { state } = drawing();
  assert.throws(() => sketch.master!(state, { type: 'heard', by: 'p3' }, at(5000)), /artist's team/);
  assert.throws(() => sketch.master!(state, { type: 'heard', by: 'p1' }, at(5000)), /artist's team/);
  assert.throws(() => sketch.master!(state, { type: 'nobody' }, at(5000)), /can't do that/);
  sketch.master!(state, { type: 'heard', by: 'p2' }, at(31000));
  assert.equal(state.result!.outcome, 'guessed');
  assert.equal(state.result!.by, 'p2');
  assert.equal(state.scores.blue, state.stars * 100 + 50);
  assert.throws(() => sketch.master!(state, { type: 'heard', by: 'p2' }, at(32000)), /can't do that/);

  const stolen = drawing().state;
  sketch.tick!(stolen, at(61000));
  assert.throws(() => sketch.master!(stolen, { type: 'heard', by: 'p2' }, at(62000)), /other team/);
  sketch.master!(stolen, { type: 'heard', by: 'p4' }, at(62000));
  assert.equal(stolen.result!.outcome, 'stolen');
  assert.equal(stolen.scores.red, stolen.stars * 50);

  const missed = drawing().state;
  sketch.tick!(missed, at(61000));
  sketch.master!(missed, { type: 'nobody' }, at(62000));
  assert.equal(missed.result!.outcome, 'missed');

  const solo = sketch.start(soloAt(0));
  sketch.act(solo, 'p1', { type: 'pick', index: 0 }, soloAt(0));
  assert.throws(() => sketch.master!(solo, { type: 'heard', by: 'p1' }, soloAt(1000)), /whoever said it/);
  sketch.master!(solo, { type: 'heard', by: 'p3' }, soloAt(30000));
  assert.equal(solo.points.p3, solo.stars * 100 + 50);
});

// ---- no teams: one person draws and everyone else races

const soloAt = (now: number, who = players.slice(0, 3)) => ({ now, players: who, settings: { ...settings, mode: 'solo' as const }, people: [] });

test('teams need four people, but two can play without teams', () => {
  assert.throws(() => sketch.start(at(0, players.slice(0, 3))), /Everyone for themselves/);
  const state = sketch.start(soloAt(0, players.slice(0, 2)));
  assert.equal(state.phase, 'pick');
  assert.equal(state.drawer, 'p1');
  assert.equal(state.total, 4);
  assert.equal(sketch.minPlayers, 2);
});

test('without teams everyone but the artist races, and both the guesser and the artist score', () => {
  const state = sketch.start(soloAt(0));
  sketch.act(state, 'p1', { type: 'pick', index: 0 }, soloAt(1000));
  const word = state.word!;
  for (const viewer of [[], ['p2'], ['p3']]) assert.equal(sketch.view(state, viewer, soloAt(2000)).word, null);
  assert.equal(sketch.view(state, ['p1'], soloAt(2000)).word, word);
  assert.throws(() => sketch.act(state, 'p3', { type: 'heard', by: 'p3' }, soloAt(2000)), /person drawing/);
  assert.throws(() => sketch.act(state, 'p1', { type: 'heard', by: 'p1' }, soloAt(2000)), /whoever said it/);
  sketch.act(state, 'p1', { type: 'heard', by: 'p3' }, soloAt(31000));
  assert.equal(state.phase, 'reveal');
  assert.equal(state.points.p3, 150);
  assert.equal(state.points.p1, 75);
  assert.equal(state.result!.drawerPoints, 75);
  assert.deepEqual(state.scores, { blue: 0, red: 0 });
});

test('without teams there is no steal, and the pencil goes round everyone', () => {
  const state = sketch.start(soloAt(0));
  const drawers: string[] = [];
  let now = 0;
  for (let step = 0; step < 60 && state.phase !== 'done'; step++) {
    assert.notEqual(state.phase, 'steal');
    assert.notEqual(state.phase, 'teams');
    if (state.phase === 'draw') drawers.push(state.drawer!);
    now = sketch.due!(state)!;
    sketch.tick!(state, soloAt(now));
  }
  assert.deepEqual(drawers, ['p1', 'p2', 'p3', 'p1', 'p2', 'p3']);
  assert.deepEqual(sketch.view(state, [], soloAt(now)).winners, []);
  assert.throws(() => sketch.master!(state, { type: 'shuffle' }, soloAt(now)), /no teams/);
});

test('without teams the most points wins, and that goes on the leaderboard', () => {
  const state = sketch.start(soloAt(0));
  sketch.act(state, 'p1', { type: 'pick', index: 0 }, soloAt(0));
  sketch.act(state, 'p1', { type: 'heard', by: 'p2' }, soloAt(30000));
  assert.throws(() => sketch.act(state, 'p2', { type: 'team', team: 'red' }, soloAt(30000)));
  state.n = state.total;
  sketch.act(state, 'p3', { type: 'next' }, soloAt(31000));
  const view = sketch.view(state, [], soloAt(31000));
  assert.deepEqual(view.winners, ['p2']);
  assert.equal(view.winner, null);
  assert.deepEqual(sketch.results!(state, soloAt(31000)), [
    { playerId: 'p1', points: 75, won: false },
    { playerId: 'p2', points: 150, won: true },
    { playerId: 'p3', points: 0, won: false },
  ]);
});

test('a game without teams ends if only one person is left', () => {
  const state = sketch.start(soloAt(0, players.slice(0, 2)));
  sketch.playersChanged!(state, soloAt(1000, players.slice(0, 1)));
  assert.equal(state.phase, 'done');
});

test('the word list is clean', () => {
  const all = [...WORDS[1], ...WORDS[2], ...WORDS[3]];
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.length >= 200);
  for (const word of all) assert.match(word, /^[a-z]+( [a-z]+)*$/);
  // No word should count as a right answer for another.
});

test('strokes from the browser are checked before they are stored', () => {
  assert.equal(cleanOps([['s', 1, 0, 1, 10, 20, 30, 40]]), '[["s",1,0,1,10,20,30,40]]');
  assert.ok(cleanOps([['u', 3], ['c']]));
  assert.equal(cleanOps([['s', 1, 0, 1, 10]]), null);
  assert.equal(cleanOps([['s', 1, 9, 1, 10, 20]]), null);
  assert.equal(cleanOps([['s', 1, 0, 4, 10, 20]]), null);
  assert.ok(cleanOps([['s', 1, inkFrom('#ff8800'), 3, 10, 20]]));
  assert.equal(cleanOps([['s', 1, 0x2000000, 1, 10, 20]]), null);
  assert.equal(cleanOps([['s', 1, 0, 1, 10, 2000]]), null);
  assert.equal(cleanOps([['s', 1, 0, 1, 10.5, 20]]), null);
  assert.equal(cleanOps([['x']]), null);
  assert.equal(cleanOps('nope'), null);
  assert.equal(cleanOps([['s', 1, 0, 1, '<script>', 2]]), null);
});
