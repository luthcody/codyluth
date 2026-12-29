import { describe, expect, it, vi } from 'vitest';
import type { RoomView } from '../lib/games/types';
import { Player, addPeople, call, database, newGame, startGame, setUpDatabase } from './helpers';

setUpDatabase();

const HOUR = 60 * 60 * 1000;
const NOT_YOUR_TURN = "409 It's not your team's turn.";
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
  it('goes ask, answer, then the other team', async () => {
    const { first, second } = await startGame();
    expect(await second.refused('ask', { text: 'Hat?' })).toBe(NOT_YOUR_TURN);
    expect(await first.does('ask', { text: ' Glasses? ' })).toMatchObject({ phase: 'answer', turn: first.team });

    expect(await first.refused('answer', { yes: true })).toBe(NOT_YOUR_TURN);
    expect(await first.refused('ask', { text: 'Again?' })).toBe(MOVED_ON);
    const room = await second.does('answer', { yes: true });
    expect(room).toMatchObject({ phase: 'ask', turn: second.team });
    expect(room.log).toEqual([
      { kind: 'question', team: first.team, by: expect.any(String), text: 'Glasses?', answer: 'yes' },
    ]);
  });

  it('allows a question asked out loud', async () => {
    const { first } = await startGame();
    expect((await first.does('ask')).log[0]).toMatchObject({ text: '', answer: null });
  });

  it('lets an answer be corrected only until the next move', async () => {
    const { first, second } = await startGame();
    expect(await first.refused('fixAnswer', { yes: false })).toBe('409 There is no answer to change.');
    await first.does('ask', { text: 'Beard?' });
    await second.does('answer', { yes: true });
    expect(await first.refused('fixAnswer', { yes: false })).toBe(NOT_YOUR_TURN);
    expect((await second.does('fixAnswer', { yes: false })).log[0]).toMatchObject({ answer: 'no' });
    await second.does('ask', { text: 'Hat?' });
    expect(await second.refused('fixAnswer', { yes: true })).toBe(MOVED_ON);
  });

  it('refuses unknown actions', async () => {
    const { first } = await startGame();
    expect(await first.refused('cheat')).toBe('400 Unknown action.');
  });
});

describe('flipping faces', () => {
  it('is shared with teammates, while opponents see only the count', async () => {
    const { code, blue, red } = await startGame();
    const teammate = await Player.join(code, 'Bob', 'blue');
    const [a, b] = (await blue.sees()).board.map((p) => p.id);
    await blue.does('flip', { personId: a, down: true });
    await blue.does('flip', { personId: a, down: true }); // a double tap changes nothing
    await teammate.does('flip', { personId: b, down: true });

    expect((await blue.sees()).down).toEqual([a, b]);
    expect((await teammate.sees()).down).toEqual([a, b]);
    expect(await red.sees()).toMatchObject({ down: [], opponentUp: 2 });

    expect((await blue.does('flip', { personId: a, down: false })).down).toEqual([b]);
    expect(await blue.refused('flip', { personId: 'nobody', down: true })).toBe("400 That person isn't on the board.");
  });

  it('keeps every tap when teammates tap at the same moment', async () => {
    const { code, blue } = await startGame({ people: 6 });
    const team = [blue, await Player.join(code, 'Bob', 'blue'), await Player.join(code, 'Bill', 'blue')];
    const ids = (await blue.sees()).board.map((p) => p.id);
    await Promise.all(ids.map((personId, i) => team[i % 3].does('flip', { personId, down: true })));
    expect((await blue.sees()).down.sort()).toEqual(ids.sort());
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
        database.prepare("INSERT INTO rooms VALUES (?, 1, ?, '{}')").bind(`#${i}`, Date.now())
      )
    );
    expect((await call('/guess-who', { method: 'POST' })).status).toBe(201);
    expect((await call('/guess-who', { method: 'POST' })).status).toBe(503);
  });
});

describe('watching on a TV', () => {
  const onTv = async () => (await (await call('/guess-who')).json()).code;
  const watch = async (code: string): Promise<RoomView> => (await (await call(`/guess-who/${code}`)).json()).room;

  it('picks the newest game with players, and drops it two hours after its last move', async () => {
    expect(await onTv()).toBeNull();
    const empty = await newGame();
    expect(await onTv()).toBe(empty);
    const played = await newGame();
    await Player.join(played, 'Ann', 'blue');
    await newGame();
    expect(await onTv()).toBe(played);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 2 * HOUR + 60_000);
    expect(await onTv()).toBeNull();
  });

  it('shows how many faces are left, and both secrets only once the game is over', async () => {
    const { code, first, second } = await startGame();
    const { right, wrong } = await guesses(first);
    await first.does('flip', { personId: wrong, down: true });
    expect(await watch(code)).toMatchObject({
      left: { [first.team]: 3, [second.team]: 4 },
      mySecret: null,
      theirSecret: null,
      reveal: null,
    });
    expect(await first.sees()).toMatchObject({ reveal: null, theirSecret: null });
    await first.does('guess', { personId: right });
    expect((await watch(code)).reveal).toEqual(await secrets(code));
  });
});
