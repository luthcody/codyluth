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

/** Everyone in a group's pool, for the games. */
export async function listPeople(group: string) {
  const { results } = await db().prepare('SELECT id, name, focus, version FROM people WHERE group_id = ? ORDER BY seq').bind(group).all<Row>();
  return results.map(toPerson);
}

/** One person as the games know them, or null if they aren't in the group's pool. */
export async function getPerson(group: string, id: unknown) {
  if (typeof id !== 'string' || !id) return null;
  const row = await db().prepare('SELECT id, name, focus, version FROM people WHERE id = ? AND group_id = ?').bind(id, group).first<Row>();
  return row && toPerson(row);
}

/** Everyone in a group's pool, for the photo page. */
export async function listPool(group: string) {
  const { results } = await db().prepare(`SELECT ${POOL_COLUMNS} FROM people WHERE group_id = ? ORDER BY seq`).bind(group).all<PoolRow>();
  return results.map(toPoolPerson);
}

export async function findPerson(group: string, id: string) {
  const row = await db().prepare(`SELECT ${POOL_COLUMNS} FROM people WHERE id = ? AND group_id = ?`).bind(id, group).first<PoolRow>();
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

/** Returns null when the group is already at its limit. */
export async function addPerson(group: string, name: string, photo: ArrayBuffer, isCartoon: boolean): Promise<PoolPerson | null> {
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
      `INSERT INTO people (id, name, focus, photo, cartoon, cartoon_at, group_id)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE (SELECT COUNT(*) FROM people WHERE group_id = ?7) < ?8`
    )
    .bind(person.id, person.name, JSON.stringify(person.focus), photo, person.cartoon, Date.now(), group, MAX_PEOPLE)
    .run();
  return meta.changes ? person : null;
}

export async function updatePerson(group: string, id: string, changes: { name?: unknown; focus?: unknown }) {
  const row = await db()
    .prepare(
      `UPDATE people SET name = COALESCE(?, name), focus = COALESCE(?, focus)
       WHERE id = ? AND group_id = ? RETURNING ${POOL_COLUMNS}`
    )
    .bind(cleanName(changes.name) || null, changes.focus ? JSON.stringify(cleanFocus(changes.focus)) : null, id, group)
    .first<PoolRow>();
  return row && toPoolPerson(row);
}

export async function removePerson(group: string, id: string) {
  const [removed] = await db().batch([
    db().prepare('DELETE FROM people WHERE id = ? AND group_id = ?').bind(id, group),
    db().prepare('DELETE FROM person_originals WHERE person_id = ?1 AND NOT EXISTS (SELECT 1 FROM people WHERE id = ?1)').bind(id),
  ]);
  return removed.meta.changes > 0;
}

export async function readPhoto(group: string, id: string) {
  const row = await db()
    .prepare('SELECT photo, version FROM people WHERE id = ? AND group_id = ?')
    .bind(id, group)
    .first<{ photo: number[]; version: number }>();
  return row && { photo: new Uint8Array(row.photo), version: row.version };
}

/** Someone as the owner sees them, who can look across groups. `same` is equal for the same person in two groups. */
export type AnyPerson = Person & { group: string; same: string };

/** Everyone in every group. Only for the owner. */
export async function listEveryone(): Promise<AnyPerson[]> {
  const { results } = await db()
    .prepare('SELECT id, name, focus, version, group_id, COALESCE(same_as, id) AS same FROM people ORDER BY group_id, seq')
    .all<Row & { group_id: string; same: string }>();
  return results.map((row) => ({ ...toPerson(row), group: row.group_id, same: row.same }));
}

/** Any group's photo. Only for the owner. */
export async function readAnyPhoto(id: string) {
  const row = await db().prepare('SELECT group_id FROM people WHERE id = ?').bind(id).first<{ group_id: string }>();
  return row && readPhoto(row.group_id, id);
}

/**
 * Puts people from other groups in this one too, with the picture they have now, so nothing is
 * drawn again. From then on each group has its own copy: a new name, a new picture or removing
 * them changes nothing in the other. Skips anyone who is already there. Returns how many were added.
 */
export async function copyPeople(ids: string[], group: string) {
  const now = Date.now();
  let added = 0;
  for (const id of new Set(ids)) {
    const copy = randomHex(8);
    const [made] = await db().batch([
      db()
        .prepare(
          `INSERT INTO people (id, name, focus, photo, cartoon, cartoon_at, group_id, same_as)
           SELECT ?1, name, focus, photo, CASE cartoon WHEN 'working' THEN 'waiting' ELSE cartoon END, ?2, ?3, COALESCE(same_as, id)
           FROM people AS source
           WHERE id = ?4 AND group_id <> ?3 AND (SELECT COUNT(*) FROM people WHERE group_id = ?3) < ?5
             AND NOT EXISTS (
               SELECT 1 FROM people AS here
               WHERE here.group_id = ?3 AND COALESCE(here.same_as, here.id) = COALESCE(source.same_as, source.id)
             )`
        )
        .bind(copy, now, group, id, MAX_PEOPLE),
      db()
        .prepare(
          `INSERT INTO person_originals (person_id, photo)
           SELECT ?1, photo FROM person_originals WHERE person_id = ?2 AND EXISTS (SELECT 1 FROM people WHERE id = ?1)`
        )
        .bind(copy, id),
    ]);
    added += made.meta.changes ? 1 : 0;
  }
  return added;
}
