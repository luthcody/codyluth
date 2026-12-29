import { describe, expect, it, vi } from 'vitest';
import type { RoomView } from '../lib/games/types';
import { Player, addPeople, call, database, newGame, startGame, setUpDatabase } from './helpers';

setUpDatabase();

const HOUR = 60 * 60 * 1000;
const NOT_YOUR_TURN = "409 It's not your team's turn.";
const NOT_CAPTAIN = "409 You're not the captain this turn.";
const MOVED_ON = '409 The game has already moved on.';

/** Reads the secrets from the database, because the API never gives them away. */
async function secrets(code: string) {
  const row = await database.prepare('SELECT state FROM rooms WHERE code = ?').bind(code).first<{ state: string }>();
  return JSON.parse(row!.state).secrets as { blue: string; red: string };
}

/** Who the player should guess, and somebody it would be wrong to guess. */
async function guesses(player: Player) {
  const right = (await secrets(player.code))[player.team === 'blue' ? 'red' : 'blue'];
  const wrong = (await player.sees()).board.find((p) => p.id !== right)!.id;
  return { right, wrong };
}

/** Asks and answers a question, so the team whose turn it is can flip faces. */
async function reachFlipping(asker: Player, answerer: Player) {
  await asker.does('ask', { text: 'Hat?' });
  await answerer.does('answer', { yes: true });
}

const onlyOnTeam = (room: RoomView, team: 'blue' | 'red') =>
  room.players.filter((p) => p.team === team).map((p) => p.id);

/** A game whose first team has three players: the captain, then Two and Three. */
async function teamGame(options: Parameters<typeof startGame>[0] = {}) {
  const game = await startGame(options);
  const two = await Player.join(game.code, 'Two', game.first.team);
  const three = await Player.join(game.code, 'Three', game.first.team);
  const [oneId, twoId, threeId] = onlyOnTeam(await two.sees(), game.first.team);
  return { ...game, two, three, oneId, twoId, threeId };
}

describe('lobby', () => {
  it('makes a four-letter code that works in either case', async () => {
    const code = await newGame();
    expect(code).toMatch(/^[A-HJKMNP-Z]{4}$/);
    const response = await call(`/guess-who/${code.toLowerCase()}`);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.json()).room).toMatchObject({ code, phase: 'lobby', me: null });
    expect((await call('/guess-who/IIII')).status).toBe(404);
  });

  it('needs a name and a team to join', async () => {
    const code = await newGame();
    await expect(Player.join(code, '  ', 'blue')).rejects.toThrow('Type your name first.');
    await expect(Player.join(code, 'Ann', 'green' as any)).rejects.toThrow('Pick a team.');
  });

  it('lets players switch team and choose the wrong-guess rule', async () => {
    const ann = await Player.join(await newGame(), 'Ann', 'blue');
    expect((await ann.does('switchTeam')).me?.team).toBe('red');
    expect((await ann.does('setRule', { wrongGuess: 'game' })).wrongGuess).toBe('game');
    expect(await ann.refused('setRule', { wrongGuess: 'maybe' })).toBe('400 Unknown rule.');
  });

  it('needs both teams and at least four people to start', async () => {
    const code = await newGame();
    await addPeople(3);
    const ann = await Player.join(code, 'Ann', 'blue');
    expect(await ann.refused('start')).toBe('409 Both teams need at least one player.');
    await Player.join(code, 'Ben', 'red');
    expect(await ann.refused('start')).toBe('409 Add at least 4 family photos first.');
    await addPeople(1);
    expect(await ann.does('start')).toMatchObject({ phase: 'ask', opponentUp: 4 });
  });

  it('holds 40 players, however quickly they join', async () => {
    const code = await newGame();
    for (let i = 0; i < 39; i++) await Player.join(code, `P${i}`, 'blue');
    await Player.join(code, 'Last', 'red');
    await expect(Player.join(code, 'Extra', 'red')).rejects.toThrow('This game is full.');
  });

  it('ignores actions from anyone who has not joined', async () => {
    const stranger = new Player(await newGame(), 'made-up-token', 'blue');
    expect(await stranger.refused('start')).toBe('403 Join the game first.');
  });
});

describe('dealing', () => {
  it('puts 24 different people on the board when there are more', async () => {
    const { blue } = await startGame({ people: 26 });
    const { board } = await blue.sees();
    expect(new Set(board.map((p) => p.id)).size).toBe(24);
  });

  it('gives each team one secret person from the board and shows only their own', async () => {
    const { code, blue, red } = await startGame();
    const late = await Player.join(code, 'Late', 'blue');
    const actual = await secrets(code);
    for (const [player, own] of [[blue, actual.blue], [late, actual.blue], [red, actual.red]] as const) {
      const room = await player.sees();
      expect(room.mySecret).toBe(own);
      expect(room.theirSecret).toBeNull();
      expect(room.board.some((p) => p.id === own)).toBe(true);
    }
    const visitor = (await (await call(`/guess-who/${code}`)).json()).room as RoomView;
    expect(visitor).toMatchObject({ me: null, mySecret: null, theirSecret: null, down: [] });
  });

  it('never sends the private tokens of other players', async () => {
    const { blue, red } = await startGame();
    const seen = JSON.stringify(await blue.sees());
    expect(seen).not.toContain(red.token);
    expect(seen).not.toContain(blue.token);
  });
});

describe('taking turns', () => {
  it('goes ask, answer, flip, then the other team after locking in', async () => {
    const { first, second } = await startGame();
    expect(await second.refused('ask', { text: 'Hat?' })).toBe(NOT_YOUR_TURN);
    expect(await first.does('ask', { text: ' Glasses? ' })).toMatchObject({ phase: 'answer', turn: first.team });

    expect(await first.refused('answer', { yes: true })).toBe(NOT_YOUR_TURN);
    expect(await first.refused('ask', { text: 'Again?' })).toBe(MOVED_ON);
    const room = await second.does('answer', { yes: true });
    expect(room).toMatchObject({ phase: 'flip', turn: first.team });
    expect(await second.refused('lockIn')).toBe(NOT_YOUR_TURN);
    expect(await first.does('lockIn')).toMatchObject({ phase: 'ask', turn: second.team });
    expect(room.log).toEqual([
      { kind: 'question', team: first.team, by: expect.any(String), text: 'Glasses?', answer: 'yes' },
    ]);
  });

  it('allows a question asked out loud', async () => {
    const { first } = await startGame();
    expect((await first.does('ask')).log[0]).toMatchObject({ text: '', answer: null });
  });

  it('lets an answer be corrected only until the other team locks in', async () => {
    const { first, second } = await startGame();
    expect(await second.refused('fixAnswer', { yes: false })).toBe(MOVED_ON);
    await first.does('ask', { text: 'Beard?' });
    await second.does('answer', { yes: true });
    expect(await first.refused('fixAnswer', { yes: false })).toBe(NOT_YOUR_TURN);
    expect((await second.does('fixAnswer', { yes: false })).log[0]).toMatchObject({ answer: 'no' });
    await first.does('lockIn');
    expect(await second.refused('fixAnswer', { yes: true })).toBe(MOVED_ON);
  });

  it('refuses unknown actions', async () => {
    const { first } = await startGame();
    expect(await first.refused('cheat')).toBe('400 Unknown action.');
  });
});

describe('flipping faces', () => {
  it('is only for the captain, after an answer', async () => {
    const { first, second, two } = await teamGame();
    const [a, b] = (await first.sees()).board.map((p) => p.id);
    expect(await first.refused('flip', { personId: a, down: true })).toBe(MOVED_ON);
    await reachFlipping(first, second);
    expect(await two.refused('flip', { personId: a, down: true })).toBe(NOT_CAPTAIN);
    expect(await second.refused('flip', { personId: a, down: true })).toBe(NOT_YOUR_TURN);
    await first.does('flip', { personId: a, down: true });
    await first.does('flip', { personId: a, down: true }); // a double tap changes nothing
    await first.does('flip', { personId: b, down: true });

    expect((await two.sees()).down).toEqual([a, b]);
    expect(await second.sees()).toMatchObject({ down: [], opponentUp: 2 });
    expect((await first.does('flip', { personId: a, down: false })).down).toEqual([b]);
    expect(await first.refused('flip', { personId: 'nobody', down: true })).toBe("400 That person isn't on the board.");
  });

  it('keeps every suggestion when teammates tap at the same moment, and shows them only to the team', async () => {
    const { code, first, second, two, three, twoId, threeId } = await teamGame();
    const [a, b, c] = (await first.sees()).board.map((p) => p.id);
    expect(await two.refused('suggest', { personId: a, down: true })).toBe(MOVED_ON);
    await reachFlipping(first, second);
    await Promise.all([
      two.does('suggest', { personId: a, down: true }),
      three.does('suggest', { personId: a, down: false }),
      two.does('suggest', { personId: b, down: true }),
      three.does('suggest', { personId: c, down: true }),
    ]);
    const { suggestions, down } = await first.sees();
    expect(down).toEqual([]);
    expect(suggestions).toHaveLength(4);
    expect(suggestions).toContainEqual({ by: threeId, personId: a, down: false });
    expect((await second.sees()).suggestions).toEqual([]);
    expect((await (await call(`/guess-who/${code}`)).json()).room.suggestions).toEqual([]);

    // Following one clears it, and leaves the teammate who disagreed.
    expect((await first.does('flip', { personId: a, down: true })).suggestions).toHaveLength(3);
    expect((await two.does('suggest', { personId: b, down: null })).suggestions.some((s) => s.by === twoId)).toBe(false);
    await first.does('lockIn');
    await reachFlipping(second, two);
    expect((await second.sees()).suggestions).toEqual([]);
  });
});

describe('captains', () => {
  const captainOf = async (player: Player) => (await player.sees()).captains[player.team];

  it('change every turn, and come round again', async () => {
    const { first, second, two, three, oneId, twoId, threeId } = await teamGame();
    const order = [first, two, three, first];
    for (const [i, id] of [oneId, twoId, threeId, oneId].entries()) {
      expect(await captainOf(first)).toBe(id);
      expect(await order[(i + 1) % 3].refused('ask')).toBe(NOT_CAPTAIN);
      await reachFlipping(order[i], second);
      await order[i].does('lockIn');
      await reachFlipping(second, two);
      await second.does('lockIn'); // a team of one is always its own captain
    }
  });

  it('are skipped when they have been gone a while, and can be replaced as soon as they are away', async () => {
    const { first, second, two, three, twoId, threeId } = await teamGame();
    await reachFlipping(first, second);
    expect(await two.refused('takeOver')).toBe('409 Your captain is back.');
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 60 * 1000);
    expect(await second.refused('takeOver')).toBe(NOT_YOUR_TURN);
    await two.does('takeOver');
    expect(await captainOf(two)).toBe(twoId);
    await two.does('lockIn');
    expect(await captainOf(two)).toBe(threeId);
    vi.spyOn(Date, 'now').mockReturnValue(now + 10 * 60 * 1000);
    for (const player of [second, two]) await player.sees();
    await reachFlipping(second, two);
    await second.does('lockIn');
    expect(await captainOf(two)).toBe(twoId); // Three and the first captain are both long gone
  });

  it('pass the role on when they leave, also when nobody else is there yet', async () => {
    const { code, first, second, two, three, twoId } = await teamGame();
    await first.does('leave');
    expect(await captainOf(two)).toBe(twoId);
    await two.does('leave');
    await three.does('leave');
    const late = await Player.join(code, 'Late', first.team);
    await reachFlipping(late, second);
  });

  it('are given to a game that was saved before captains existed', async () => {
    const { code, first } = await startGame();
    await database
      .prepare("UPDATE rooms SET state = json_remove(state, '$.captains', '$.suggestions', '$.proposal', '$.refused')")
      .run();
    expect((await first.does('ask')).phase).toBe('answer');
    expect((await call(`/guess-who/${code}`)).status).toBe(200);
  });
});

describe('guessing', () => {
  it('wins with the right person, and then shows both secrets', async () => {
    const { code, first, second } = await startGame();
    const { right } = await guesses(first);
    expect(await second.refused('guess', { personId: right })).toBe(NOT_YOUR_TURN);
    expect(await first.does('guess', { personId: right })).toMatchObject({
      phase: 'over',
      winner: first.team,
      theirSecret: right,
    });
    expect((await second.sees()).theirSecret).toBe((await secrets(code))[first.team]);
    expect(await second.refused('ask', { text: 'Hat?' })).toBe(MOVED_ON);
  });

  it('costs the turn when wrong, and flips that face down', async () => {
    const { first, second } = await startGame({ wrongGuess: 'turn' });
    const { wrong } = await guesses(first);
    expect(await first.does('guess', { personId: wrong })).toMatchObject({
      phase: 'ask',
      turn: second.team,
      winner: null,
      down: [wrong],
      theirSecret: null,
    });
  });

  it('costs the game when wrong, if the lobby chose that', async () => {
    const { first, second } = await startGame({ wrongGuess: 'game' });
    const { wrong } = await guesses(first);
    expect(await first.does('guess', { personId: wrong })).toMatchObject({ phase: 'over', winner: second.team });
  });
});

describe('agreeing on a guess', () => {
  it('waits for every teammate, and tells nobody else who it is', async () => {
    const { code, first, second, two, three, twoId } = await teamGame();
    const { right } = await guesses(first);
    expect(await two.refused('guess', { personId: right })).toBe(NOT_CAPTAIN);
    expect(await first.does('guess', { personId: right })).toMatchObject({
      phase: 'ask',
      proposal: { personId: right, agreed: [] },
    });
    expect(await second.refused('agree', { personId: right, yes: true })).toBe(NOT_YOUR_TURN);
    expect(await first.refused('agree', { personId: right, yes: true })).toBe('409 The captain has changed their mind.');
    expect(await two.does('agree', { personId: right, yes: true })).toMatchObject({ phase: 'ask', proposal: { agreed: [twoId] } });
    const tv = (await (await call(`/guess-who/${code}`)).json()).room;
    for (const room of [await second.sees(), tv]) expect(room).toMatchObject({ proposal: null, agreeing: true });
    expect(await three.does('agree', { personId: right, yes: true })).toMatchObject({ phase: 'over', winner: first.team });
  });

  it('is called off by one no, and the captain can still ask', async () => {
    const { first, second, two, three } = await teamGame();
    const { wrong } = await guesses(first);
    await first.does('guess', { personId: wrong });
    await two.does('agree', { personId: wrong, yes: true });
    expect(await three.does('agree', { personId: wrong, yes: false })).toMatchObject({
      phase: 'ask',
      turn: first.team,
      proposal: null,
      refused: { by: 'Three' },
      log: [],
    });
    expect((await second.sees()).refused).toBeNull();
    expect(await two.refused('agree', { personId: wrong, yes: true })).toBe('409 The captain has changed their mind.');
    await first.does('ask');
  });

  it('counts a yes only for the person it was about', async () => {
    const { first, two } = await teamGame();
    const { right, wrong } = await guesses(first);
    await first.does('guess', { personId: wrong });
    await two.does('agree', { personId: wrong, yes: true });
    await first.does('cancelGuess');
    expect((await first.does('guess', { personId: right })).proposal).toEqual({ personId: right, agreed: [] });
    expect(await two.refused('agree', { personId: wrong, yes: true })).toBe('409 The captain has changed their mind.');
  });

  it('does not wait for teammates who have gone', async () => {
    const { first, second, two } = await teamGame();
    const { wrong } = await guesses(first);
    await first.does('guess', { personId: wrong });
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 60 * 1000);
    await first.sees();
    expect(await two.does('agree', { personId: wrong, yes: true })).toMatchObject({ phase: 'ask', turn: second.team, down: [wrong] });
  });
});

describe('sharing a device', () => {
  /** Ann and Kid share a device, and Bo has their own. The blue team goes first. */
  async function sharedGame() {
    await addPeople(4);
    const code = await newGame();
    const ann = await Player.join(code, 'Ann', 'blue');
    const kid = (await ann.does('addPlayer', { name: ' Kid ' })).mine[1];
    const bo = await Player.join(code, 'Bo', 'blue');
    const red = await Player.join(code, 'Rob', 'red');
    if ((await ann.does('start')).turn === 'red') {
      await reachFlipping(red, ann);
      await red.does('lockIn');
    }
    return { code, ann, kid, bo, red };
  }

  it('gives each person their own turn as captain', async () => {
    const { ann, kid, bo, red } = await sharedGame();
    const captains: string[] = [];
    for (const captain of [ann, ann, bo, ann]) {
      const { me, captains: now } = await captain.sees();
      expect(now.blue).toBe(me!.id);
      captains.push(me!.name);
      await reachFlipping(captain, red);
      await captain.does('lockIn');
      await reachFlipping(red, ann);
      await red.does('lockIn');
    }
    expect(captains).toEqual(['Ann', 'Kid', 'Bo', 'Ann']);
    expect((await bo.sees()).players.find((p) => p.id === kid.id)).toMatchObject({ team: 'blue', online: true });
  });

  it('lets each person suggest, but only for people on that device', async () => {
    const { ann, kid, bo, red } = await sharedGame();
    await reachFlipping(ann, red);
    const { board, me } = await ann.sees();
    const personId = board[0].id;
    expect((await ann.does('suggest', { as: kid.id, personId, down: true })).suggestions).toEqual([
      { by: kid.id, personId, down: true },
    ]);
    expect(await bo.refused('suggest', { as: kid.id, personId, down: true })).toBe("403 That player isn't on this device.");
    expect(await bo.refused('flip', { as: me!.id, personId, down: true })).toBe("403 That player isn't on this device.");
  });

  it('asks each person on the device about a guess', async () => {
    const { ann, kid, bo } = await sharedGame();
    const { right } = await guesses(ann);
    expect(await ann.does('guess', { personId: right })).toMatchObject({ phase: 'ask' });
    expect(await bo.does('agree', { personId: right, yes: true })).toMatchObject({ phase: 'ask' });
    expect(await ann.does('agree', { as: kid.id, personId: right, yes: true })).toMatchObject({ phase: 'over', winner: 'blue' });
  });

  it('keeps people together when switching team or leaving, unless one is removed', async () => {
    const ann = await Player.join(await newGame(), 'Ann', 'blue');
    expect(await ann.refused('addPlayer', { name: ' ' })).toBe('400 Type their name first.');
    const kid = (await ann.does('addPlayer', { name: 'Kid' })).mine[1];
    await ann.does('addPlayer', { name: 'Gran' });
    expect((await ann.does('switchTeam')).mine.map((p) => p.team)).toEqual(['red', 'red', 'red']);
    expect((await ann.does('leave', { as: kid.id })).mine.map((p) => p.name)).toEqual(['Ann', 'Gran']);
    expect(await ann.does('leave')).toMatchObject({ me: null, mine: [], players: [] });
  });
});

describe('after a game', () => {
  async function finishedGame() {
    const game = await startGame();
    await game.first.does('guess', { personId: (await guesses(game.first)).right });
    return game;
  }

  it('replays with the same teams, and the other team goes first', async () => {
    const { first, second } = await finishedGame();
    expect(await first.does('start')).toMatchObject({ phase: 'ask', turn: second.team, winner: null, log: [], down: [] });
  });

  it('goes back to the lobby to change teams', async () => {
    const { first } = await finishedGame();
    expect(await first.does('toLobby')).toMatchObject({ phase: 'lobby', board: [], mySecret: null, winner: null });
    await first.does('switchTeam');
  });

  it('cannot be restarted halfway through', async () => {
    const { first } = await startGame();
    expect(await first.refused('start')).toBe(MOVED_ON);
    expect(await first.refused('toLobby')).toBe(MOVED_ON);
    expect(await first.refused('switchTeam')).toBe(MOVED_ON);
  });
});

describe('coming and going', () => {
  it('shows players as away once they stop checking in', async () => {
    const { blue, red } = await startGame();
    const online = async () => Object.fromEntries((await blue.sees()).players.map((p) => [p.name, p.online]));
    await red.sees();
    expect(await online()).toEqual({ Bea: true, Rob: true });
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 60 * 1000);
    expect(await online()).toEqual({ Bea: true, Rob: false });
  });

  it('removes a player who leaves', async () => {
    const { blue, red } = await startGame();
    expect((await red.does('leave')).me).toBeNull();
    expect((await blue.sees()).players.map((p) => p.name)).toEqual(['Bea']);
  });

  it('clears out games a day after the last move', async () => {
    const old = await newGame();
    const played = await newGame();
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 23 * HOUR);
    await Player.join(played, 'Ann', 'blue');
    clock.mockReturnValue(now + 25 * HOUR);
    await newGame();
    expect((await call(`/guess-who/${old}`)).status).toBe(404);
    expect((await call(`/guess-who/${played}`)).status).toBe(200);
  });

  it('allows 200 open games', async () => {
    await database.batch(
      Array.from({ length: 199 }, (_, i) =>
        database.prepare("INSERT INTO rooms (code, version, updated_at, state) VALUES (?, 1, ?, '{}')").bind(`#${i}`, Date.now())
      )
    );
    expect((await call('/guess-who', { method: 'POST' })).status).toBe(201);
    expect((await call('/guess-who', { method: 'POST' })).status).toBe(503);
  });
});

describe('watching on a TV', () => {
  const onTv = async () => (await (await call('/guess-who')).json()).code;
  const watch = async (code: string): Promise<RoomView> => (await (await call(`/guess-who/${code}`)).json()).room;

  it('picks the newest game, and drops it once nobody has it open', async () => {
    expect(await onTv()).toBeNull();
    const played = await newGame();
    await Player.join(played, 'Ann', 'blue');
    expect(await onTv()).toBe(played);
    const empty = await newGame();
    expect(await onTv()).toBe(empty);
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 4 * 60_000);
    expect(await onTv()).toBe(played); // a game nobody joined gives up its place sooner
    clock.mockReturnValue(now + 11 * 60_000);
    expect(await onTv()).toBeNull();
  });

  it('shows how many faces are left, and both secrets only once the game is over', async () => {
    const { code, first, second } = await startGame();
    const { right, wrong } = await guesses(first);
    await reachFlipping(first, second);
    await first.does('flip', { personId: wrong, down: true });
    expect(await watch(code)).toMatchObject({
      left: { [first.team]: 3, [second.team]: 4 },
      mySecret: null,
      theirSecret: null,
      reveal: null,
    });
    expect(await first.sees()).toMatchObject({ reveal: null, theirSecret: null });
    await first.does('lockIn');
    await reachFlipping(second, first);
    await second.does('lockIn');
    await first.does('guess', { personId: right });
    expect((await watch(code)).reveal).toEqual(await secrets(code));
  });
});

describe('the game master', () => {
  /** Ann's device started the game. Bo joined from another one. */
  async function mastered() {
    await addPeople(4);
    const { code, token } = await (await call('/guess-who', { method: 'POST' })).json();
    const join = async (name: string, team: string, player?: string) =>
      (await (await call(`/guess-who/${code}`, { method: 'POST', player, json: { type: 'join', name, team } })).json()).token;
    const ann = new Player(code, await join('Ann', 'blue', token), 'blue');
    const bo = new Player(code, await join('Bo', 'red'), 'red');
    return { code, token, ann, bo };
  }

  it('is the device that started the game, and nobody else can use the controls', async () => {
    const { token, ann, bo } = await mastered();
    expect(ann.token).toBe(token);
    expect(await ann.sees()).toMatchObject({ isMaster: true, masterName: 'Ann' });
    expect((await bo.sees()).isMaster).toBe(false);
    for (const type of ['pause', 'resume', 'end', 'remove', 'skipCaptain']) {
      expect(await bo.refused(type)).toBe('403 Only the game master can do that.');
    }
  });

  it('can pause, which stops every move until the game carries on', async () => {
    const { ann, bo } = await mastered();
    const first = (await ann.does('start')).turn === 'blue' ? ann : bo;
    await ann.does('pause');
    expect(await first.refused('ask')).toBe('409 The game is paused.');
    await ann.does('resume');
    await first.does('ask');
  });

  it('can end the game for good, which frees its place', async () => {
    const { code, ann, bo } = await mastered();
    await ann.does('end');
    expect(await bo.refused('start')).toBe('409 This game has ended.');
    expect((await (await call('/play')).json()).games).toEqual([]);
    expect((await (await call(`/play?room=${code}`)).json()).kind).toBeNull();
  });

  it('can be replaced only once they have been away for three minutes', async () => {
    const { ann, bo } = await mastered();
    await ann.sees();
    expect(await bo.refused('claimMaster')).toBe('409 The game master is back.');
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 4 * 60_000);
    expect(await bo.does('claimMaster')).toMatchObject({ isMaster: true, masterName: 'Bo' });
    expect(await ann.refused('pause')).toBe('403 Only the game master can do that.');
  });
});
