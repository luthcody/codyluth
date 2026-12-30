import { beforeEach, describe, expect, it, vi } from 'vitest';
import { definitionOf } from '../lib/games/registry';
import type { GameView } from '../lib/games/kit/types';
import { addPeople, call, env, setUpDatabase } from './helpers';

setUpDatabase();

// The example game stands in for every game built on the shared base.
beforeEach(() => {
  env.GAMES_DEMO = '1';
});

/** Sends something to a game, as a device. Gives back the status, any message, and what that device then sees. */
async function send(code: string, token: string | null, json: Record<string, unknown>) {
  const response = await call(`/play/${code}`, { method: 'POST', player: token, json });
  const { room, token: next, error } = await response.json();
  return { status: response.status, error, token: next as string, room: room as GameView };
}
const see = async (code: string, token: string | null = null): Promise<GameView> =>
  (await (await call(`/play/${code}`, { player: token })).json()).room;
const create = async (kind = 'demo') => call('/play', { method: 'POST', json: { kind } });

/** Ann's device started the game, and Kid is on it too. Bo has their own. */
async function demoGame() {
  const { code, token: ann } = await (await create()).json();
  await send(code, ann, { type: 'join', name: 'Ann' });
  await send(code, ann, { type: 'join', name: 'Kid' });
  const { token: bo, room } = await send(code, null, { type: 'join', name: 'Bo' });
  for (const token of [ann, bo]) await see(code, token); // phones check in as soon as they have joined
  const [annId, kidId, boId] = room.players.map((p) => p.id);
  const pick = (token: string, number: number, as?: string) => send(code, token, { type: 'act', as, action: { type: 'pick', number } });
  return { code, ann, bo, annId, kidId, boId, pick };
}

function clock() {
  const start = Date.now();
  const spy = vi.spyOn(Date, 'now').mockReturnValue(start);
  return (seconds: number) => spy.mockReturnValue(start + seconds * 1000);
}

describe('starting games', () => {
  it('only offers the example game when it is switched on', async () => {
    expect((await (await call('/play')).json()).kinds).toContain('demo');
    delete env.GAMES_DEMO;
    expect(definitionOf('demo')).toBeUndefined();
    expect((await create()).status).toBe(404);
  });

  it('allows four at once, and says which kind each is', async () => {
    const codes: string[] = [];
    for (const kind of ['demo', 'guess-who', 'demo', 'demo']) codes.push((await (await create(kind)).json()).code);
    expect((await create()).status).toBe(409);
    const { games } = await (await call('/play')).json();
    expect(games.map((game: any) => game.code)).toEqual(codes);
    expect((await (await call(`/play?room=${codes[1]}`)).json()).kind).toBe('guess-who');
  });
});

describe('playing', () => {
  it('needs the game master and enough players to start', async () => {
    const { code, token } = await (await create()).json();
    await send(code, token, { type: 'join', name: 'Ann' });
    expect((await send(code, token, { type: 'start' })).error).toBe('This game needs at least 2 players.');
    const { token: bo } = await send(code, null, { type: 'join', name: 'Bo' });
    expect((await send(code, bo, { type: 'start' })).status).toBe(403);
    expect((await send(code, token, { type: 'start' })).room.phase).toBe('playing');
  });

  it('shows a device only its own hidden choices, and never a token', async () => {
    const { code, ann, bo, annId, kidId, pick } = await demoGame();
    await send(code, ann, { type: 'start' });
    await pick(ann, 3);
    expect((await pick(ann, 4, kidId)).room.game.picks).toEqual({ [annId]: 3, [kidId]: 4 });
    for (const room of [await see(code, bo), await see(code)]) {
      expect(room.game.picks).toEqual({});
      expect(JSON.stringify(room)).not.toContain(ann);
    }
  });

  it("does not let a device play as someone who isn't on it", async () => {
    const { code, ann, bo, kidId, pick } = await demoGame();
    await send(code, ann, { type: 'start' });
    expect((await pick(bo, 5, kidId)).error).toBe("That player isn't on this device.");
    expect((await pick('made-up', 5)).status).toBe(403);
  });

  it('keeps every move when everyone taps at once', async () => {
    const { code, ann, bo, annId, kidId, boId, pick } = await demoGame();
    await send(code, ann, { type: 'start' });
    await Promise.all([pick(ann, 1), pick(ann, 2, kidId), pick(bo, 2)]);
    expect((await see(code)).game).toMatchObject({ step: 'reveal', picks: { [annId]: 1, [kidId]: 2, [boId]: 2 }, scores: { [annId]: 1 } });
  });
});

describe('the clock', () => {
  it('ends a round on time with nobody tapping', async () => {
    const { code, ann } = await demoGame();
    const at = clock();
    await send(code, ann, { type: 'start' });
    at(19);
    expect((await see(code)).game.step).toBe('pick');
    at(21);
    expect((await see(code)).game.step).toBe('reveal');
  });

  it('stands still while paused', async () => {
    const { code, ann, bo, pick } = await demoGame();
    const at = clock();
    await send(code, ann, { type: 'start' });
    at(10);
    expect((await send(code, bo, { type: 'pause' })).status).toBe(403);
    await send(code, ann, { type: 'pause' });
    at(100);
    expect(await see(code)).toMatchObject({ paused: true, game: { step: 'pick' } });
    expect((await pick(bo, 1)).error).toBe('The game is paused.');
    await send(code, ann, { type: 'resume' });
    at(109);
    expect((await see(code)).game.step).toBe('pick');
    at(111);
    expect((await see(code)).game.step).toBe('reveal');
  });
});

describe('playing as yourself', () => {
  const leaders = async (kind: string) => (await (await call(`/leaderboard?kind=${kind}`)).json()).rows;

  it('counts a finished game once for each family member, and leaves guests out', async () => {
    await addPeople(1);
    const [person] = (await (await call('/people')).json()).people;
    const { code, token } = await (await create()).json();
    const at = clock();
    const { room } = await send(code, token, { type: 'join', personId: person.id });
    expect(room.players[0]).toMatchObject({ name: 'Person 1', person: { id: person.id } });
    expect((await send(code, null, { type: 'join', personId: person.id })).error).toBe('Person 1 is already in this game.');
    expect((await send(code, null, { type: 'join', personId: 'nobody' })).status).toBe(404);
    await send(code, null, { type: 'join', name: 'Guest' });
    await send(code, token, { type: 'settings', settings: { rounds: 1 } });
    await send(code, token, { type: 'start' });
    await send(code, token, { type: 'act', action: { type: 'pick', number: 5 } });
    for (const seconds of [21, 42, 63]) {
      at(seconds);
      await Promise.all([see(code), see(code), see(code)]); // several screens notice at the same moment
    }
    expect((await see(code)).phase).toBe('over');
    expect(await leaders('demo')).toEqual([expect.objectContaining({ person: expect.objectContaining({ id: person.id }), games: 1 })]);
    expect(await leaders('guess-who')).toEqual([]);
  });
});

describe('the TV window of a game nobody has open', () => {
  const listed = async (code: string) =>
    ((await (await call('/play')).json()).games as { code: string; away: boolean }[]).find((game) => game.code === code);

  it('goes after a minute and comes back with the first phone', async () => {
    const tick = clock();
    const { code, ann } = await demoGame();
    expect((await listed(code))?.away).toBe(false);

    tick(50);
    expect((await listed(code))?.away).toBe(false);
    tick(61);
    expect(await listed(code)).toMatchObject({ away: true, players: 3 }); // still running, so it keeps its place

    await see(code, ann);
    expect((await listed(code))?.away).toBe(false);
  });

  it('stays while the game master waits for the first player to join', async () => {
    const tick = clock();
    const { code, token } = await (await create()).json();
    for (const seconds of [30, 60, 90, 120, 150, 180, 210]) {
      tick(seconds);
      await see(code, token);
      expect((await listed(code))?.away).toBe(false);
    }
    tick(280);
    expect((await listed(code))?.away).toBe(true);
    tick(600);
    expect(await listed(code)).toBeUndefined(); // nobody ever joined, so it stops running altogether
  });
});
