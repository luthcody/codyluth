import { describe, expect, it, vi } from 'vitest';
import { FAMILY_CODE, call, env, newGame, signIn, setUpDatabase } from './helpers';

setUpDatabase();

const status = async (cookie: string | null) => (await call('/session', { cookie })).json();
const from = (address: string) => ({ headers: { 'cf-connecting-ip': address } });

describe('family code', () => {
  it('signs a device in with a long-lived, locked-down cookie', async () => {
    const response = await signIn(FAMILY_CODE);
    expect(response.status).toBe(200);
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toContain(`Max-Age=${60 * 60 * 24 * 180}`);
    expect(cookie.toLowerCase()).not.toContain(FAMILY_CODE.toLowerCase());
    expect(await status(cookie.split(';')[0])).toEqual({ configured: true, signedIn: true });
  });

  it('also works on plain http, for running locally', async () => {
    const response = await signIn(FAMILY_CODE, { origin: 'http://localhost:8787' });
    expect(response.headers.get('set-cookie')).not.toMatch(/Secure/i);
  });

  it('ignores capitals and stray spaces', async () => {
    expect((await signIn(`  ${FAMILY_CODE.toUpperCase()} `)).status).toBe(200);
  });

  it('refuses anything else', async () => {
    for (const wrong of ['nope', '', null, 7, { code: FAMILY_CODE }]) {
      const response = await signIn(wrong, from(`wrong-${JSON.stringify(wrong)}`));
      expect(response.status).toBe(401);
      expect(response.headers.get('set-cookie')).toBeNull();
    }
    const notJson = await call('/session', { method: 'POST', body: 'not json', cookie: null });
    expect(notJson.status).toBe(401);
  });

  it('does not accept a made-up cookie', async () => {
    expect(await status(null)).toEqual({ configured: true, signedIn: false });
    expect(await status('family_games=0123abcd')).toEqual({ configured: true, signedIn: false });
  });

  it('signs everyone out when the code changes', async () => {
    const cookie = (await signIn(FAMILY_CODE)).headers.get('set-cookie')!.split(';')[0];
    env.GAMES_FAMILY_CODE = 'something new';
    expect((await status(cookie)).signedIn).toBe(false);
  });

  it('stays locked until the code and database are set up', async () => {
    env.GAMES_FAMILY_CODE = '  ';
    expect(await status(null)).toEqual({ configured: false, signedIn: false });
    expect((await signIn('')).status).toBe(503);
    env.GAMES_FAMILY_CODE = FAMILY_CODE;
    env.GAMES_DB = undefined;
    expect(await status(null)).toEqual({ configured: false, signedIn: false });
    expect((await signIn(FAMILY_CODE)).status).toBe(503);
  });
});

describe('attempt limit', () => {
  it('blocks an address after ten wrong tries, even with the right code, for ten minutes', async () => {
    for (let i = 0; i < 10; i++) expect((await signIn('nope', from('1.1.1.1'))).status).toBe(401);
    expect((await signIn(FAMILY_CODE, from('1.1.1.1'))).status).toBe(429);
    expect((await signIn(FAMILY_CODE, from('2.2.2.2'))).status).toBe(200);

    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 11 * 60 * 1000);
    expect((await signIn(FAMILY_CODE, from('1.1.1.1'))).status).toBe(200);
  });

  it('counts tries sent all at once', async () => {
    const tries = await Promise.all(Array.from({ length: 15 }, () => signIn('nope', from('3.3.3.3'))));
    expect(tries.filter((response) => response.status === 401)).toHaveLength(10);
    expect(tries.filter((response) => response.status === 429)).toHaveLength(5);
  });

  it('starts the count again after a correct code', async () => {
    for (let i = 0; i < 9; i++) await signIn('nope', from('4.4.4.4'));
    expect((await signIn(FAMILY_CODE, from('4.4.4.4'))).status).toBe(200);
    expect((await signIn('nope', from('4.4.4.4'))).status).toBe(401);
  });
});

describe('QR code passes', () => {
  const passFor = async (room = '') => (await (await call(`/session/pass${room && `?room=${room}`}`)).json()).pass as string;
  const scan = async (pass: unknown, room?: string) =>
    (await call('/session', { method: 'POST', cookie: null, json: { pass, room }, ...from(`scan-${Math.random()}`) })).status;

  it('sign a phone in to the game they were made for, until it ends', async () => {
    const { code, token } = await (await call('/guess-who', { method: 'POST' })).json();
    const other = await newGame();
    const pass = await passFor(code);
    expect(pass.toLowerCase()).not.toContain(FAMILY_CODE.toLowerCase());
    expect(await scan(pass, code)).toBe(200);
    expect(await scan(pass, other)).toBe(401);
    expect(await scan(pass)).toBe(401);
    expect(await scan('', code)).toBe(401);
    await call(`/guess-who/${code}`, { method: 'POST', player: token, json: { type: 'end' } });
    expect(await scan(pass, code)).toBe(401);
  });

  it('without a game last a day or two', async () => {
    const pass = await passFor();
    expect(await scan(pass)).toBe(200);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 48 * 60 * 60 * 1000);
    expect(await scan(pass)).toBe(401);
  });

  it('count towards the attempt limit', async () => {
    const json = { pass: 'made-up' };
    for (let i = 0; i < 10; i++) await call('/session', { method: 'POST', cookie: null, json, ...from('5.5.5.5') });
    expect((await signIn(FAMILY_CODE, from('5.5.5.5'))).status).toBe(429);
  });
});

it('keeps everything behind the family code', async () => {
  const requests: [string, string][] = [
    ['GET', '/people'],
    ['POST', '/people?name=A'],
    ['PATCH', '/people/abc'],
    ['DELETE', '/people/abc'],
    ['GET', '/people/abc/photo'],
    ['POST', '/people/abc/cartoon'],
    ['DELETE', '/people/abc/cartoon'],
    ['POST', '/people/link'],
    ['GET', '/session/pass'],
    ['GET', '/play'],
    ['POST', '/play'],
    ['GET', '/play/ABCD'],
    ['POST', '/play/ABCD'],
    ['GET', '/leaderboard'],
    ['GET', '/sketch/strokes'],
    ['POST', '/sketch/strokes'],
    ['GET', '/guess-who'],
    ['POST', '/guess-who'],
    ['GET', '/guess-who/ABCD'],
    ['POST', '/guess-who/ABCD'],
  ];
  for (const [method, path] of requests) {
    expect((await call(path, { method, cookie: null })).status, `${method} ${path}`).toBe(401);
  }
});
