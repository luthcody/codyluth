import { readFileSync, readdirSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import * as blankCards from '../app/api/games/blanks/[code]/cards/route';
import * as drawing from '../app/api/games/drawings/[id]/route';
import * as drawings from '../app/api/games/drawings/route';
import * as fibsSort from '../app/api/games/fibs/[code]/sort/route';
import * as mostLikelyFresh from '../app/api/games/most-likely/[code]/fresh/route';
import * as game from '../app/api/games/guess-who/[code]/route';
import * as games from '../app/api/games/guess-who/route';
import * as leaderboard from '../app/api/games/leaderboard/route';
import * as cartoon from '../app/api/games/people/[id]/cartoon/route';
import * as photo from '../app/api/games/people/[id]/photo/route';
import * as person from '../app/api/games/people/[id]/route';
import * as changes from '../app/api/games/people/changes/route';
import * as link from '../app/api/games/people/link/route';
import * as people from '../app/api/games/people/route';
import * as play from '../app/api/games/play/route';
import * as playing from '../app/api/games/play/[code]/route';
import * as mini from '../app/api/games/mini/[code]/route';
import * as owner from '../app/api/games/owner/route';
import * as ownerStats from '../app/api/games/owner/stats/route';
import * as ownerPeople from '../app/api/games/owner/people/route';
import * as pass from '../app/api/games/session/pass/route';
import * as session from '../app/api/games/session/route';
import * as tvSession from '../app/api/games/session/tv/route';
import * as strokes from '../app/api/games/sketch/strokes/route';
import * as telephoneDrawing from '../app/api/games/telephone/drawing/route';
import * as telephoneIdeas from '../app/api/games/telephone/ideas/route';
import type { Database } from '../lib/games/cloudflare';
import type { RoomView, Team } from '../lib/games/types';

export const FAMILY_CODE = 'Test Code'; // made up for the tests, not the real one

export const env: { GAMES_DB?: Database; GAMES_FAMILY_CODE?: string; GAMES_DEMO?: string; OPENAI_API_KEY?: string; CLERK_PUBLISHABLE_KEY?: string; OWNER_USER_ID?: string; LIVE?: unknown } = {};
export let database: Database;

/** Gives each test an empty copy of the real tables, in Cloudflare's own local version of D1. */
export function setUpDatabase() {
  let platform: Awaited<ReturnType<typeof getPlatformProxy<{ GAMES_DB: Database }>>>;

  beforeAll(async () => {
    platform = await getPlatformProxy({ persist: false, envFiles: [] });
    database = platform.env.GAMES_DB;
    const folder = new URL('../migrations/', import.meta.url);
    const tables = readdirSync(folder)
      .sort()
      .map((file) => readFileSync(new URL(file, folder), 'utf8').replace(/--.*$/gm, ''))
      .join('\n');
    await database.batch(
      tables
        .split(';')
        .filter((sql) => sql.trim())
        .map((sql) => database.prepare(sql))
    );
  });

  beforeEach(async () => {
    env.GAMES_DB = database;
    env.GAMES_FAMILY_CODE = FAMILY_CODE;
    delete env.OPENAI_API_KEY;
    delete env.GAMES_DEMO;
    delete env.CLERK_PUBLISHABLE_KEY;
    delete env.OWNER_USER_ID;
    delete env.LIVE;
    (globalThis as any)[Symbol.for('__cloudflare-context__')] = { env, ctx: { waitUntil: () => {} }, cf: {} };
    await database.batch(
      ['people', 'person_originals', 'openai_usage', 'rooms', 'presence', 'seats', 'sketch_strokes', 'telephone_drawings', 'telephone_ideas', 'duels', 'most_likely_questions', 'blank_cards', 'scores', 'drawings', 'sign_in_attempts', 'game_sessions', 'tv_links', 'seen_texts', 'plays'].map((table) => database.prepare(`DELETE FROM ${table}`)).concat(database.prepare("DELETE FROM game_groups WHERE id != 'family'"))
    );
  });

  afterAll(() => platform?.dispose());
}

type Options = {
  method?: string;
  cookie?: string | null;
  player?: string | null;
  json?: unknown;
  body?: BodyInit;
  headers?: Record<string, string>;
  origin?: string;
};

let familyCookie = '';

const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) }) as any;

/** Sends a request to the API route that Next would pick for this path. Signed in unless cookie is null. */
export async function call(path: string, options: Options = {}): Promise<Response> {
  const { method = 'GET', player, json, origin = 'https://site.test' } = options;
  const cookie = options.cookie === undefined ? await signedInCookie() : options.cookie;
  const req = new NextRequest(`${origin}/api/games${path}`, {
    method,
    body: json === undefined ? options.body : JSON.stringify(json),
    headers: { ...(cookie && { cookie }), ...(player && { 'x-player': player }), ...options.headers },
  });

  const [root, id, last] = req.nextUrl.pathname.replace('/api/games/', '').split('/');
  let route: any;
  let context: any;
  if (root === 'session' && id === 'pass') route = pass;
  else if (root === 'session' && id === 'tv') route = tvSession;
  else if (root === 'session') route = session;
  else if (root === 'owner' && id === 'stats') route = ownerStats;
  else if (root === 'owner' && id === 'people') route = ownerPeople;
  else if (root === 'owner') route = owner;
  else if (root === 'play' && id) [route, context] = [playing, params({ code: id })];
  else if (root === 'play') route = play;
  else if (root === 'mini') [route, context] = [mini, params({ code: id })];
  else if (root === 'fibs' && last === 'sort') [route, context] = [fibsSort, params({ code: id })];
  else if (root === 'blanks' && last === 'cards') [route, context] = [blankCards, params({ code: id })];
  else if (root === 'most-likely' && last === 'fresh') [route, context] = [mostLikelyFresh, params({ code: id })];
  else if (root === 'leaderboard') route = leaderboard;
  else if (root === 'sketch') route = strokes;
  else if (root === 'drawings' && id) [route, context] = [drawing, params({ id })];
  else if (root === 'drawings') route = drawings;
  else if (root === 'telephone' && id === 'ideas') route = telephoneIdeas;
  else if (root === 'telephone') route = telephoneDrawing;
  else if (root === 'guess-who' && id) [route, context] = [game, params({ code: id })];
  else if (root === 'guess-who') route = games;
  else if (root === 'people' && id === 'link') route = link;
  else if (root === 'people' && id === 'changes') route = changes;
  else if (root === 'people' && last === 'cartoon') [route, context] = [cartoon, params({ id })];
  else if (root === 'people' && last === 'photo') [route, context] = [photo, params({ id })];
  else if (root === 'people' && id) [route, context] = [person, params({ id })];
  else if (root === 'people') route = people;
  if (!route?.[method]) throw new Error(`No ${method} route for ${path}`);
  return route[method](req, context);
}

export const signIn = (code: unknown, options: Options = {}) =>
  call('/session', { method: 'POST', json: { code }, cookie: null, ...options });

async function signedInCookie() {
  familyCookie ||= (await signIn(FAMILY_CODE)).headers.get('set-cookie')!.split(';')[0];
  return familyCookie;
}

/** The smallest file that passes as a photo. */
export const jpeg = (...extra: number[]) => new Uint8Array([0xff, 0xd8, 0xff, ...extra]);

export async function addPeople(count: number) {
  for (let i = 1; i <= count; i++) {
    const response = await call(`/people?name=Person ${i}`, { method: 'POST', body: jpeg(i) });
    if (response.status !== 201) throw new Error(await response.text());
  }
}

export async function newGame() {
  return (await (await call('/guess-who', { method: 'POST' })).json()).code as string;
}

export class Player {
  constructor(public code: string, public token: string, public team: Team) {}

  static async join(code: string, name: string, team: Team) {
    const response = await call(`/guess-who/${code}`, { method: 'POST', json: { type: 'join', name, team } });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return new Player(code, body.token, team);
  }

  send(action: Record<string, unknown>) {
    return call(`/guess-who/${this.code}`, { method: 'POST', player: this.token, json: action });
  }

  /** Does something that should work, and returns what this player then sees. */
  async does(type: string, details: Record<string, unknown> = {}): Promise<RoomView> {
    const response = await this.send({ type, ...details });
    const body = await response.json();
    if (!response.ok) throw new Error(`${type}: ${response.status} ${body.error}`);
    return body.room;
  }

  /** Does something that should be refused, and returns the status and message. */
  async refused(type: string, details: Record<string, unknown> = {}): Promise<string> {
    const response = await this.send({ type, ...details });
    if (response.ok) throw new Error(`${type} should have been refused`);
    return `${response.status} ${(await response.json()).error}`;
  }

  async sees(): Promise<RoomView> {
    return (await (await call(`/guess-who/${this.code}`, { player: this.token })).json()).room;
  }
}

/** Starts a game with one player on each team. `first` is whoever has the first turn. */
export async function startGame(options: { people?: number; wrongGuess?: 'turn' | 'game' } = {}) {
  await addPeople(options.people ?? 4);
  const code = await newGame();
  const blue = await Player.join(code, 'Bea', 'blue');
  const red = await Player.join(code, 'Rob', 'red');
  if (options.wrongGuess) await blue.does('setRule', { wrongGuess: options.wrongGuess });
  const room = await blue.does('start');
  const [first, second] = room.turn === 'blue' ? [blue, red] : [red, blue];
  return { code, blue, red, first, second };
}

/** Every request that needs a device to be let in. */
export const familyOnly: [method: string, path: string][] = [
  ['GET', '/people'],
  ['POST', '/people?name=A'],
  ['PATCH', '/people/abc'],
  ['DELETE', '/people/abc'],
  ['GET', '/people/abc/photo'],
  ['POST', '/people/abc/cartoon'],
  ['DELETE', '/people/abc/cartoon'],
  ['POST', '/people/link'],
  ['GET', '/people/changes'],
  ['GET', '/session/pass'],
  ['GET', '/play'],
  ['POST', '/play'],
  ['GET', '/play/ABCD'],
  ['POST', '/play/ABCD'],
  ['GET', '/mini/ABCD'],
  ['POST', '/mini/ABCD'],
  ['GET', '/leaderboard'],
  ['GET', '/drawings'],
  ['POST', '/drawings'],
  ['GET', '/drawings/abc'],
  ['DELETE', '/drawings/abc'],
  ['GET', '/sketch/strokes'],
  ['POST', '/sketch/strokes'],
  ['GET', '/telephone/drawing'],
  ['POST', '/telephone/drawing'],
  ['POST', '/telephone/ideas'],
  ['POST', '/fibs/ABCD/sort'],
  ['POST', '/blanks/ABCD/cards'],
  ['POST', '/most-likely/ABCD/fresh'],
  ['GET', '/guess-who'],
  ['POST', '/guess-who'],
  ['GET', '/guess-who/ABCD'],
  ['POST', '/guess-who/ABCD'],
];
