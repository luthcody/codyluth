import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAMILY_CODE, addPeople, call, database, env, familyOnly, setUpDatabase, signIn } from './helpers';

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
const does = async (json?: unknown) => {
  const response = await ask(json);
  expect(response.status).toBe(200);
  return response.json();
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
      expect((await ask({ type: 'on' }, bearer)).status, why).toBe(403);
    }
    expect((await call('/owner')).status).toBe(403); // being let in to the games isn't enough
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
    expect(await canGetIn(cookieOf(await ask({ type: 'on' })))).toBe(true);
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
    expect(await (await call('/session', { cookie: null })).json()).toEqual({ signedIn: false, typed: false });
  });

  it('hangs up on every screen that is connected', async () => {
    const { code } = await (await call('/play', { method: 'POST', json: { kind: 'guess-who' } })).json();
    const calls: string[] = [];
    env.LIVE = { idFromName: (name: string) => name, get: (name: string) => ({ fetch: async (_: string, init: RequestInit) => (calls.push(`${init.method} ${name}`), new Response()) }) };
    await does({ type: 'on' });
    calls.length = 0;
    await does({ type: 'off' });
    expect(calls.sort()).toEqual(['DELETE LIST', 'DELETE MINI', `DELETE ${code}`].sort());
  });
});

describe('letting a TV in', () => {
  const tv = (json: unknown = {}, address = 'tv') => call('/session/tv', { method: 'POST', cookie: null, json, headers: { 'cf-connecting-ip': address } });

  it('works once the owner says yes, and only for the TV that asked', async () => {
    const link = await (await tv()).json();
    expect(await (await tv(link)).json()).toEqual({ signedIn: false });
    expect((await ask({ type: 'tv', id: link.id })).status).toBe(409); // the games are off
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
    expect((await ask({ type: 'tv', id: late.id }, bearer)).status).toBe(404);
    vi.useRealTimers();
  });

  it('is limited, without getting in the way of phones on the same network', async () => {
    for (let i = 0; i < 20; i++) expect((await tv()).status).toBe(200);
    expect((await tv()).status).toBe(429);
    const { pass } = await does({ type: 'on' });
    expect((await call('/session', { method: 'POST', cookie: null, json: { pass }, headers: { 'cf-connecting-ip': 'tv' } })).status).toBe(200);
  });
});
