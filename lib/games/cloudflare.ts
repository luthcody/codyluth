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
  GAMES_FAMILY_CODE?: string;
  /** Switches on the example game. Never set on the real site. */
  GAMES_DEMO?: string;
  OPENAI_API_KEY?: string;
  /** Only for testing against a stand-in for OpenAI. */
  OPENAI_BASE_URL?: string;
};
type Context = { env?: Env; ctx?: { waitUntil(work: Promise<unknown>): void } };

// This is what getRequestContext() from @cloudflare/next-on-pages reads. That package
// needs a newer Next than this site uses, so installing it would break npm install.
const context = (): Context => (globalThis as any)[Symbol.for('__cloudflare-request-context__')] || {};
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

export const familyCode = () => (env().GAMES_FAMILY_CODE || '').trim();
/** Switches on the example game, for trying things out on your own machine. */
export const demoMode = () => !!env().GAMES_DEMO;
export const isConfigured = () => familyCode() !== '' && !!env().GAMES_DB;

export function db() {
  const database = env().GAMES_DB;
  if (!database) throw new Error('The GAMES_DB database is not connected.');
  return database;
}

export function randomHex(bytes: number) {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

export function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
