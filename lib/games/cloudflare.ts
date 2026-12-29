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

type Env = { GAMES_DB?: Database; GAMES_FAMILY_CODE?: string; GAMES_DEMO?: string };

// This is what getRequestContext() from @cloudflare/next-on-pages reads. That package
// needs a newer Next than this site uses, so installing it would break npm install.
function env(): Env {
  return (globalThis as any)[Symbol.for('__cloudflare-request-context__')]?.env || {};
}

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
