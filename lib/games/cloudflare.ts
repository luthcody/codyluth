import { getCloudflareContext } from '@opennextjs/cloudflare';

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

type Env = { GAMES_DB?: Database; GAMES_FAMILY_CODE?: string };

/** Empty when the site isn't running on Cloudflare, such as under "next dev". */
function env(): Env {
  try {
    return getCloudflareContext().env as Env;
  } catch {
    return {};
  }
}

export const familyCode = () => (env().GAMES_FAMILY_CODE || '').trim();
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
