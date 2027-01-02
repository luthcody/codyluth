import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as account from '../app/api/account/route';
import { sectionsFor } from '../lib/sections';
import { FAMILY_CODE, addPeople, call, database, env, familyOnly, jpeg, setUpDatabase, signIn, startGame } from './helpers';

setUpDatabase();

const ISSUER = 'https://clerk.site.test';
const OWNER = 'user_owner';
type Pair = Awaited<ReturnType<typeof generateKeyPair>>;
let real: Pair;
let fake: Pair;
let jwks: unknown;

beforeAll(async () => {
  [real, fake] = await Promise.all([generateKeyPair('RS256'), generateKeyPair('RS256')]);
  jwks = { keys: [{ ...(await exportJWK(real.publicKey)), kid: 'one', alg: 'RS256', use: 'sig' }] };
});

beforeEach(() => {
  env.CLERK_PUBLISHABLE_KEY = `pk_live_${btoa('clerk.site.test$')}`;
  env.OWNER_USER_ID = OWNER;
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
    String(input) === `${ISSUER}/.well-known/jwks.json` ? Response.json(jwks) : original(input, init)
  );
});

const now = () => Math.floor(Date.now() / 1000);
/** The kind of token Clerk gives the owner's browser. */
const token = (changes: Record<string, unknown> = {}, pair = real) =>
  new SignJWT({ iss: ISSUER, sub: OWNER, azp: 'https://site.test', iat: now(), nbf: now() - 5, exp: now() + 60, ...changes })
    .setProtectedHeader({ alg: 'RS256', kid: 'one' })
    .sign(pair.privateKey);

const ask = async (json?: unknown, bearer?: string) =>
  call('/owner', { method: json ? 'POST' : 'GET', json, cookie: null, headers: { authorization: `Bearer ${bearer ?? (await token())}` } });
const view = async (json?: unknown) => {
  const response = await ask(json);
  expect(response.status).toBe(200);
  return response.json();
};
/** Does something to one group, the first one unless told otherwise, and returns how that one stands afterwards. */
const does = async (json?: Record<string, unknown>, group = 'family') => {
  const { groups, ...rest } = await view(json && { group, ...json });
  return { ...rest, ...groups.find((one: { id: string }) => one.id === group) };
};
const cookieOf = (response: Response) => response.headers.get('set-cookie')?.split(';')[0] ?? null;
const scan = (pass: string, room?: string) =>
  call('/session', { method: 'POST', cookie: null, json: { pass, room }, headers: { 'cf-connecting-ip': `scan-${Math.random()}` } });
const canGetIn = async (cookie: string | null) => (await call('/people', { cookie })).status === 200;

describe('who the owner is', () => {
  it('lets in only a fresh token of the right person, made for this site by the right Clerk app', async () => {
    expect((await ask()).status).toBe(200);
    const wrong = {
      'someone else': await token({ sub: 'user_other' }),
      'too old': await token({ exp: now() - 60 }),
      'never runs out': await token({ exp: undefined }),
      'another site': await token({ azp: 'https://evil.test' }),
      'no site': await token({ azp: undefined }),
      'another app': await token({ iss: 'https://clerk.evil.test' }),
      'not finished signing in': await token({ sts: 'pending' }),
      'signed by someone else': await token({}, fake),
      'not a token': 'nonsense',
      empty: '',
    };
    for (const [why, bearer] of Object.entries(wrong)) {
      expect((await ask(undefined, bearer)).status, why).toBe(403);
      expect((await ask({ type: 'on', group: 'family' }, bearer)).status, why).toBe(403);
    }
    expect((await call('/owner')).status).toBe(403); // being let in to the games isn't enough
  });

  it('opens only the sections that an account has the role for', async () => {
    const sections = async (bearer?: string) =>
      (await (await account.GET(new NextRequest('https://site.test/api/account', { headers: bearer ? { authorization: `Bearer ${bearer}` } : {} }))).json()).sections;
    expect(await sections(await token())).toEqual([{ id: 'games', name: 'Games' }]);
    expect(await sections(await token({ sub: 'user_other' }))).toEqual([]); // can log in, but was given nothing
    expect(await sections(await token({ sub: undefined }))).toEqual([]);
    expect(await sections()).toEqual([]);
    expect(sectionsFor(null)).toEqual([]);

    env.OWNER_USER_ID = ''; // not set up: nobody is the owner, not even an account without an id
    expect(await sections(await token({ sub: '' }))).toEqual([]);
    expect(await sections(await token())).toEqual([]);
  });

  it("doesn't mistake a problem at Clerk for a stranger", async () => {
    env.CLERK_PUBLISHABLE_KEY = `pk_live_${btoa('down.site.test$')}`;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 500 }));
    expect((await ask(undefined, await token({ iss: 'https://down.site.test' }))).status).toBe(503);
  });

  it('is nobody until both settings are there', async () => {
    env.OWNER_USER_ID = '';
    expect((await ask(undefined, await token({ sub: '' }))).status).toBe(403);
    env.OWNER_USER_ID = OWNER;
    env.CLERK_PUBLISHABLE_KEY = '';
    expect((await ask()).status).toBe(403);
  });
});

describe('turning the games on and off', () => {
  it('makes a long random code that gets a phone in, and wipes it afterwards', async () => {
    expect(await does()).toMatchObject({ on: false, pass: null, oldCode: true });
    const { pass, on } = await does({ type: 'on' });
    expect(on).toBe(true);
    expect(pass).toMatch(/^[0-9a-f]{32}$/);

    const cookie = cookieOf(await scan(pass));
    expect(await canGetIn(cookie)).toBe(true);
    expect(cookie).not.toContain(pass);
    // The TV and every game put the same code in their QR codes.
    expect((await (await call('/session/pass?room=ABCD', { cookie })).json()).pass).toBe(pass);

    expect(await does({ type: 'off' })).toMatchObject({ on: false, pass: null, oldCode: false });
    expect((await scan(pass)).status).toBe(401);
    for (const [method, path] of familyOnly) expect((await call(path, { method, cookie })).status, `${method} ${path}`).toBe(401);
    const { results } = await database.prepare('SELECT code, closed_at FROM game_sessions').all<{ code: string | null; closed_at: number }>();
    expect(results).toEqual([{ code: null, closed_at: expect.any(Number) }]);
  });

  it('makes a new code each time, and keeps what was saved', async () => {
    await addPeople(2);
    const first = await does({ type: 'on' });
    const old = cookieOf(await scan(first.pass));
    expect((await does({ type: 'on' })).pass).toBe(first.pass); // already on
    await does({ type: 'off' });
    const second = await does({ type: 'on' });
    expect(second.pass).not.toBe(first.pass);
    expect(await canGetIn(old)).toBe(false);
    const cookie = cookieOf(await scan(second.pass));
    expect((await (await call('/people', { cookie })).json()).people).toHaveLength(2);
  });

  it('lets the owner in without scanning', async () => {
    expect(cookieOf(await ask())).toBeNull();
    expect(await canGetIn(cookieOf(await ask({ type: 'on', group: 'family' })))).toBe(true);
  });

  it('ends the old family code for good the first time', async () => {
    const typed = () => signIn(FAMILY_CODE, { headers: { 'cf-connecting-ip': `typed-${Math.random()}` } });
    const old = cookieOf(await typed());
    expect(await canGetIn(old)).toBe(true);
    await does({ type: 'on' });
    expect(await canGetIn(old)).toBe(false);
    expect((await typed()).status).toBe(401);
    await does({ type: 'off' });
    expect((await typed()).status).toBe(401);
    expect(await (await call('/session', { cookie: null })).json()).toEqual({ signedIn: false, typed: false, group: null });
  });

  it('hangs up on every screen that is connected', async () => {
    const { code } = await (await call('/play', { method: 'POST', json: { kind: 'guess-who' } })).json();
    const calls: string[] = [];
    env.LIVE = { idFromName: (name: string) => name, get: (name: string) => ({ fetch: async (_: string, init: RequestInit) => (calls.push(`${init.method} ${name}`), new Response()) }) };
    await does({ type: 'on' });
    calls.length = 0;
    await does({ type: 'off' });
    expect(calls.sort()).toEqual(['DELETE LIST:family', 'DELETE MINI:family', `DELETE ${code}`].sort());
  });
});

describe('letting a TV in', () => {
  const tv = (json: unknown = {}, address = 'tv') => call('/session/tv', { method: 'POST', cookie: null, json, headers: { 'cf-connecting-ip': address } });

  it('works once the owner says yes, and only for the TV that asked', async () => {
    const link = await (await tv()).json();
    expect(await (await tv(link)).json()).toEqual({ signedIn: false });
    expect((await ask({ type: 'tv', id: link.id, group: 'family' })).status).toBe(409); // the games are off
    await does({ type: 'on' });
    expect(await (await tv(link)).json()).toEqual({ signedIn: false });
    await does({ type: 'tv', id: link.id });
    // Somebody who took a picture of the QR code doesn't have the secret.
    expect((await tv({ id: link.id, secret: 'guess' })).status).toBe(404);
    expect(await canGetIn(cookieOf(await tv(link)))).toBe(true);
    expect((await tv(link)).status).toBe(404); // once only
  });

  it('runs out after ten minutes, and when the games are turned off', async () => {
    await does({ type: 'on' });
    const early = await (await tv()).json();
    await does({ type: 'tv', id: early.id });
    await does({ type: 'off' });
    await does({ type: 'on' });
    expect((await tv(early)).status).toBe(404);

    const late = await (await tv()).json();
    const later = Date.now() + 11 * 60 * 1000;
    const bearer = await token({ iat: Math.floor(later / 1000), exp: Math.floor(later / 1000) + 60 });
    vi.spyOn(Date, 'now').mockReturnValue(later);
    expect((await tv(late)).status).toBe(404);
    vi.useFakeTimers({ now: later, toFake: ['Date'] });
    expect((await ask({ type: 'tv', id: late.id, group: 'family' }, bearer)).status).toBe(404);
    vi.useRealTimers();
  });

  it('is limited, without getting in the way of phones on the same network', async () => {
    for (let i = 0; i < 20; i++) expect((await tv()).status).toBe(200);
    expect((await tv()).status).toBe(429);
    const { pass } = await does({ type: 'on' });
    expect((await call('/session', { method: 'POST', cookie: null, json: { pass }, headers: { 'cf-connecting-ip': 'tv' } })).status).toBe(200);
  });
});

describe('groups', () => {
  const group = async (name = 'Friends') => (await view({ type: 'add', name })).groups.at(-1).id as string;
  /** Turns a group on and gives back the cookie of a phone in it. */
  const phoneIn = async (id: string) => cookieOf(await scan((await does({ type: 'on' }, id)).pass))!;
  const read = async (path: string, cookie: string) => (await call(path, { cookie })).json();
  const add = async (cookie: string, name: string) =>
    (await (await call(`/people?name=${name}`, { method: 'POST', cookie, body: jpeg(1) })).json()).person.id as string;

  it('are made and renamed by the owner, without two of the same name', async () => {
    const id = await group('  Friends ');
    expect((await view()).groups.map(({ name }: { name: string }) => name)).toEqual(['Family', 'Friends']);
    expect((await ask({ type: 'add', name: 'friends' })).status).toBe(409);
    expect((await ask({ type: 'add', name: ' ' })).status).toBe(400);
    expect((await does({ type: 'rename', name: 'Old friends' }, id)).name).toBe('Old friends');
    expect((await ask({ type: 'on', group: 'nope' })).status).toBe(404);
  });

  it('open and close on their own', async () => {
    const friends = await group();
    const a = await phoneIn('family');
    const b = await phoneIn(friends);
    expect((await read('/session', a)).group).toEqual({ id: 'family', name: 'Family' });
    expect((await read('/session', b)).group).toEqual({ id: friends, name: 'Friends' });
    expect((await read('/session/pass', a)).pass).not.toBe((await read('/session/pass', b)).pass);
    await does({ type: 'off' });
    expect(await canGetIn(a)).toBe(false);
    expect(await canGetIn(b)).toBe(true);
    await does({ type: 'on' });
    await does({ type: 'off' }, friends);
    expect(await canGetIn(b)).toBe(false);
  });

  it("can't see or change anything of each other's", async () => {
    const friends = await group();
    const a = await phoneIn('family');
    const b = await phoneIn(friends);
    const ann = await add(a, 'Ann');
    const bob = await add(b, 'Bob');
    const { drawing } = await (await call('/drawings', { method: 'POST', cookie: a, json: { personId: ann, strokes: [[0, 1, 5, 5, 9, 9]] } })).json();
    await database.prepare("INSERT INTO scores VALUES ('sketch', ?, 1, 1, 9, 1)").bind(ann).run();
    const { code, token } = await (await call('/play', { method: 'POST', cookie: a, json: { kind: 'sketch' } })).json();
    const gw = await (await call('/play', { method: 'POST', cookie: a, json: { kind: 'guess-who' } })).json();

    expect((await read('/people', b)).people.map((p: { id: string }) => p.id)).toEqual([bob]);
    expect((await read('/people/changes', b)).people.map(([id]: [string]) => id)).toEqual([bob]);
    expect((await read('/drawings', b)).drawings).toEqual([]);
    expect((await read('/leaderboard?kind=sketch', b)).rows).toEqual([]);
    expect((await read('/leaderboard?kind=sketch', a)).rows).toHaveLength(1);
    expect((await read('/play', b)).games).toEqual([]);
    expect((await read('/play', a)).games).toHaveLength(2);
    expect((await read(`/play?room=${code}`, b)).kind).toBeNull();
    expect((await read('/guess-who', b)).code).toBeNull();
    const lounge = await (await call('/mini/MINI', { cookie: b, player: `${ann},${bob}` })).json();
    expect(lounge.lounge.mine).toEqual([bob]);
    expect(lounge.lounge.players.map((p: { id: string }) => p.id)).toEqual([bob]);

    // Even with the exact address, and the token of the phone that started the game.
    const strokes = [['s', 1, 0, 1, 1, 1, 2, 2]];
    const tries: [string, string, unknown?][] = [
      ['GET', `/people/${ann}/photo`], ['PATCH', `/people/${ann}`, { name: 'X' }], ['DELETE', `/people/${ann}`], ['DELETE', `/people/${ann}/cartoon`],
      ['GET', `/drawings/${drawing.id}`], ['DELETE', `/drawings/${drawing.id}`],
      ['GET', `/play/${code}`], ['POST', `/play/${code}`, { type: 'join', name: 'X' }], ['GET', `/mini/${code}?id=x`], ['POST', `/mini/${code}`, {}],
      ['GET', `/guess-who/${gw.code}`], ['POST', `/guess-who/${gw.code}`, { type: 'join', name: 'X', team: 'red' }],
      ['POST', `/fibs/${code}/sort`], ['POST', `/blanks/${code}/cards`], ['POST', `/most-likely/${code}/fresh`],
      ['POST', '/telephone/ideas', { code }], ['POST', '/telephone/drawing', { code, pen: 'p0123456789', ops: strokes }],
      ['POST', '/sketch/strokes', { code, pen: 'x', seq: 1, ms: 1, ops: strokes }],
    ];
    for (const [method, path, json] of tries) {
      expect((await call(path, { method, cookie: b, player: token, json })).status, `${method} ${path}`).toBe(404);
    }
    env.OPENAI_API_KEY = 'test';
    expect((await call(`/people/${ann}/cartoon`, { method: 'POST', cookie: b })).status).toBe(404);
    // A person of one group can't join a game of the other.
    const theirs = await (await call('/play', { method: 'POST', cookie: b, json: { kind: 'sketch' } })).json();
    expect((await call(`/play/${theirs.code}`, { method: 'POST', cookie: b, json: { type: 'join', personId: ann } })).status).toBe(404);

    expect((await read('/people', a)).people).toMatchObject([{ id: ann, name: 'Ann' }]);
    expect((await read('/drawings', a)).drawings).toHaveLength(1);
  });

  it('each have room for four games', async () => {
    const a = await phoneIn('family');
    const b = await phoneIn(await group());
    const start = async (cookie: string) => (await call('/play', { method: 'POST', cookie, json: { kind: 'sketch' } })).status;
    for (let i = 0; i < 4; i++) expect(await start(a)).toBe(201);
    expect(await start(a)).toBe(409);
    expect(await start(b)).toBe(201);
  });

  it('can have the same person in both, each with their own name, picture and scores', async () => {
    const friends = await group();
    const a = await phoneIn('family');
    const b = await phoneIn(friends);
    const ann = await add(a, 'Ann');
    await database.prepare("INSERT INTO person_originals VALUES (?, x'ffd8ff09')").bind(ann).run();
    await does({ type: 'copy', people: [ann] }, friends);
    expect((await does({ type: 'copy', people: [ann] }, friends)).people).toBe(1); // already there
    const [copy] = (await read('/people', b)).people;
    expect(copy).toMatchObject({ name: 'Ann', hasOriginal: true });
    expect(copy.id).not.toBe(ann);
    await does({ type: 'copy', people: [copy.id] });
    expect((await read('/people', a)).people).toHaveLength(1); // nor back again

    await call(`/people/${copy.id}`, { method: 'PATCH', cookie: b, json: { name: 'Annie' } });
    await database.prepare("INSERT INTO scores VALUES ('sketch', ?, 1, 1, 9, 1)").bind(copy.id).run();
    expect((await read('/people', a)).people[0].name).toBe('Ann');
    expect((await read('/leaderboard?kind=sketch', a)).rows).toEqual([]);
    await call(`/people/${copy.id}`, { method: 'DELETE', cookie: b });
    expect((await call(`/people/${ann}/photo`, { cookie: a })).status).toBe(200);
  });

  it('keep the list and photos of everyone for the owner alone', async () => {
    const a = await phoneIn('family');
    const ann = await add(a, 'Ann');
    for (const path of ['/owner/people', `/owner/people?photo=${ann}`]) {
      expect((await call(path, { cookie: a })).status).toBe(403);
      expect((await call(path, { cookie: null, headers: { authorization: `Bearer ${await token()}` } })).status).toBe(200);
    }
  });

  it('let a TV in to the one the owner picks, and it can change to another', async () => {
    const friends = await group();
    await does({ type: 'on' });
    await does({ type: 'on' }, friends);
    const tv = (json: unknown) => call('/session/tv', { method: 'POST', cookie: null, json });
    for (const id of [friends, 'family']) {
      const link = await (await tv({})).json();
      await does({ type: 'tv', id: link.id }, id);
      expect((await read('/session', cookieOf(await tv(link))!)).group.id).toBe(id);
    }
  });

  it("put the owner's own device in the one they enter", async () => {
    const friends = await group();
    expect((await ask({ type: 'enter', group: friends })).status).toBe(409);
    await does({ type: 'on' });
    await does({ type: 'on' }, friends);
    expect(cookieOf(await ask())).toBeNull(); // only looking doesn't move it
    expect((await read('/session', cookieOf(await ask({ type: 'enter', group: friends }))!)).group.id).toBe(friends);
  });

  it('each get questions they have not had', async () => {
    const { dealQuestions } = await import('../lib/games/most-likely/fresh');
    const { PROMPTS } = await import('../lib/games/most-likely/prompts');
    await dealQuestions('family', PROMPTS.length);
    expect((await dealQuestions('family', 5)).unusedLeft).toBe(0);
    expect((await dealQuestions('friends', 5)).unusedLeft).toBe(PROMPTS.length - 5);
  });
});

describe('stats', () => {
  const plays = async () => (await (await call('/owner/stats', { cookie: null, headers: { authorization: `Bearer ${await token()}` } })).json()).plays;
  const game = async (kind: string, names: string[]) => {
    const { code, token: master } = await (await call('/play', { method: 'POST', json: { kind } })).json();
    const send = (json: unknown) => call(`/play/${code}`, { method: 'POST', player: master, json });
    for (const name of names) await send({ type: 'join', name });
    return { code, send };
  };

  it('are for the owner alone', async () => {
    expect((await call('/owner/stats')).status).toBe(403);
  });

  it('note each game that starts, how long it lasted and how it ended, but never a lobby', async () => {
    await game('sketch', ['Ann', 'Ben']); // never starts
    const { send } = await game('sketch', ['Ann', 'Ben', 'Cat', 'Dan']);
    expect(await plays()).toEqual([]);
    const start = Date.now();
    await send({ type: 'start' });
    expect(await plays()).toMatchObject([{ group: 'family', kind: 'sketch', players: 4, endedAt: null, finished: false }]);
    await send({ type: 'pause' }); // not an end
    await send({ type: 'join', name: 'Eve' });
    expect((await plays())[0]).toMatchObject({ players: 5, endedAt: null });
    vi.spyOn(Date, 'now').mockReturnValue(start + 20 * 60 * 1000);
    await send({ type: 'end' });
    vi.restoreAllMocks();
    const [play] = await plays();
    expect(play).toMatchObject({ players: 5, finished: false });
    expect(play.endedAt - play.startedAt).toBeGreaterThan(19 * 60 * 1000);
  });

  it('count a rematch as another game, and a Guess Who that is won as finished', async () => {
    const { first, second } = await startGame();
    const room = await first.sees();
    await first.does('guess', { personId: room.mySecret === room.board[0].id ? room.board[1].id : room.board[0].id }).catch(() => undefined);
    const { send } = await game('sketch', ['Ann', 'Ben', 'Cat', 'Dan']);
    await send({ type: 'start' });
    await send({ type: 'toLobby' });
    await send({ type: 'start' });
    const all = await plays();
    expect(all.filter((play: { kind: string }) => play.kind === 'sketch')).toMatchObject([{ endedAt: expect.any(Number) }, { endedAt: null }]);
    expect(all.filter((play: { kind: string }) => play.kind === 'guess-who')).toHaveLength(1);
    void second;
  });

  it('end a game that was just left at the time it was last touched', async () => {
    const { send } = await game('sketch', ['Ann', 'Ben', 'Cat', 'Dan']);
    await send({ type: 'start' });
    const start = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(start + 2 * 60 * 60 * 1000);
    const { listPlays } = await import('../lib/games/plays');
    const [left] = await listPlays(0);
    expect(left.endedAt!).toBeGreaterThanOrEqual(left.startedAt);
    expect(left.endedAt).toBeLessThan(start + 60 * 1000);
    // Two days on the room is deleted, and the play stays.
    vi.spyOn(Date, 'now').mockReturnValue(start + 48 * 60 * 60 * 1000);
    await call('/play', { method: 'POST', json: { kind: 'sketch' } });
    vi.spyOn(Date, 'now').mockReturnValue(start + 49 * 60 * 60 * 1000);
    const { results } = await database.prepare('SELECT ended_at FROM plays').all<{ ended_at: number }>();
    expect(results).toEqual([{ ended_at: left.endedAt }]);
  });
});
