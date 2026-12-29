import { db, randomHex } from './cloudflare';
import { DEFAULT_FOCUS, Focus, Person, PoolPerson, UNNAMED } from './types';

export const MAX_PEOPLE = 200;
// Photos are read and saved as hex text, which is twice their size, and D1 stops at 2 MB.
export const MAX_PHOTO_BYTES = 950 * 1000;

type Row = { id: string; name: string; focus: string; version: number };
type PoolRow = Row & { cartoon: PoolPerson['cartoon']; cartoon_at: number; has_original: number };

/** A drawing that has taken this long was cut off, so let people try it again. */
export const CARTOON_TIMEOUT_MS = 4 * 60 * 1000;

const POOL_COLUMNS = `id, name, focus, version, cartoon, cartoon_at,
  EXISTS (SELECT 1 FROM person_originals WHERE person_id = people.id) AS has_original`;

const toPerson = ({ id, name, focus, version }: Row): Person => ({ id, name, focus: JSON.parse(focus), version });

const toPoolPerson = (row: PoolRow): PoolPerson => ({
  ...toPerson(row),
  cartoon: row.cartoon === 'working' && Date.now() - row.cartoon_at > CARTOON_TIMEOUT_MS ? 'failed' : row.cartoon,
  hasOriginal: !!row.has_original,
});

/** Everyone in the family pool, for the games. */
export async function listPeople() {
  const { results } = await db().prepare('SELECT id, name, focus, version FROM people ORDER BY seq').all<Row>();
  return results.map(toPerson);
}

/** One person as the games know them, or null if they aren't in the pool. */
export async function getPerson(id: unknown) {
  if (typeof id !== 'string' || !id) return null;
  const row = await db().prepare('SELECT id, name, focus, version FROM people WHERE id = ?').bind(id).first<Row>();
  return row && toPerson(row);
}

/** Everyone in the family pool, for the photo page. */
export async function listPool() {
  const { results } = await db().prepare(`SELECT ${POOL_COLUMNS} FROM people ORDER BY seq`).all<PoolRow>();
  return results.map(toPoolPerson);
}

export async function findPerson(id: string) {
  const row = await db().prepare(`SELECT ${POOL_COLUMNS} FROM people WHERE id = ?`).bind(id).first<PoolRow>();
  return row && toPoolPerson(row);
}

export function cleanName(value: unknown, max = 24) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function cleanFocus(value: any): Focus {
  const clamp = (n: unknown, min: number, max: number, fallback: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  return {
    x: clamp(value?.x, 0, 100, DEFAULT_FOCUS.x),
    y: clamp(value?.y, 0, 100, DEFAULT_FOCUS.y),
    zoom: clamp(value?.zoom, 1, 4, DEFAULT_FOCUS.zoom),
  };
}

export function isJpeg(photo: ArrayBuffer | Uint8Array) {
  const bytes = new Uint8Array(photo);
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** Returns null when the family is already at its limit. */
export async function addPerson(name: string, photo: ArrayBuffer, isCartoon: boolean): Promise<PoolPerson | null> {
  const person: PoolPerson = {
    id: randomHex(8),
    name: name || UNNAMED,
    focus: DEFAULT_FOCUS,
    version: 1,
    cartoon: isCartoon ? 'done' : 'waiting',
    hasOriginal: false,
  };
  const { meta } = await db()
    .prepare(
      `INSERT INTO people (id, name, focus, photo, cartoon, cartoon_at)
       SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM people) < ?`
    )
    .bind(person.id, person.name, JSON.stringify(person.focus), photo, person.cartoon, Date.now(), MAX_PEOPLE)
    .run();
  return meta.changes ? person : null;
}

export async function updatePerson(id: string, changes: { name?: unknown; focus?: unknown }) {
  const row = await db()
    .prepare(
      `UPDATE people SET name = COALESCE(?, name), focus = COALESCE(?, focus)
       WHERE id = ? RETURNING ${POOL_COLUMNS}`
    )
    .bind(cleanName(changes.name) || null, changes.focus ? JSON.stringify(cleanFocus(changes.focus)) : null, id)
    .first<PoolRow>();
  return row && toPoolPerson(row);
}

export async function removePerson(id: string) {
  const [removed] = await db().batch([
    db().prepare('DELETE FROM people WHERE id = ?').bind(id),
    db().prepare('DELETE FROM person_originals WHERE person_id = ?').bind(id),
  ]);
  return removed.meta.changes > 0;
}

export async function readPhoto(id: string) {
  const row = await db()
    .prepare('SELECT photo, version FROM people WHERE id = ?')
    .bind(id)
    .first<{ photo: number[]; version: number }>();
  return row && { photo: new Uint8Array(row.photo), version: row.version };
}
