import { getCloudflareContext } from '@opennextjs/cloudflare';
import { toHex } from './family';

export { toHex };

type Result<T> = { results: T[]; meta: { changes: number } };

type Statement = {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<Result<T>>;
  run(): Promise<Result<unknown>>;
};

/** The parts of Cloudflare's D1 database API that the games use. */
export type Database = {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<Result<any>[]>;
};

type Env = {
  GAMES_DB?: Database;
  /** Holds the open connections of each game (LiveRoom in worker.ts). */
  LIVE?: DurableObjectNamespace;
  /** The old way in. Stops counting once the games have been turned on from the settings page. */
  GAMES_FAMILY_CODE?: string;
  /** Which Clerk app people log in with, and who the owner is there. Neither is a secret. */
  CLERK_PUBLISHABLE_KEY?: string;
  OWNER_USER_ID?: string;
  /** Switches on the example game. Never set on the real site. */
  GAMES_DEMO?: string;
  OPENAI_API_KEY?: string;
  /** Only for testing against a stand-in for OpenAI. */
  OPENAI_BASE_URL?: string;
};
type Context = { env?: Env; ctx?: { waitUntil(work: Promise<unknown>): void } };

/** Empty when the site isn't running on Cloudflare, such as under "next dev". */
function context(): Context {
  try {
    return getCloudflareContext() as Context;
  } catch {
    return {};
  }
}
const env = () => context().env || {};

/** Lets work finish (for up to 30 seconds) even if the phone that asked for it goes to sleep. */
export function keepGoing<T>(work: Promise<T>) {
  context().ctx?.waitUntil(work.catch(() => {}));
  return work;
}

export const openAi = () => ({
  key: (env().OPENAI_API_KEY || '').trim(),
  url: env().OPENAI_BASE_URL || 'https://api.openai.com/v1',
});

/** Missing in tests, under "next dev" and in branch previews, where screens just check now and then. */
export const liveRooms = () => env().LIVE;

export const familyCode = () => (env().GAMES_FAMILY_CODE || '').trim();
/** Switches on the example game, for trying things out on your own machine. */
export const demoMode = () => !!env().GAMES_DEMO;
/** False under "next dev" and in branch previews, where the games are simply locked. */
export const hasDatabase = () => !!env().GAMES_DB;

export const ownerSettings = () => ({
  publishableKey: (env().CLERK_PUBLISHABLE_KEY || '').trim(),
  userId: (env().OWNER_USER_ID || '').trim(),
});

export function db() {
  const database = env().GAMES_DB;
  if (!database) throw new Error('The GAMES_DB database is not connected.');
  return database;
}

export function randomHex(bytes: number) {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}
