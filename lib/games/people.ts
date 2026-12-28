import { db, randomHex } from './cloudflare';
import { DEFAULT_FOCUS, Focus, Person } from './types';

export const MAX_PEOPLE = 60;
export const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024; // D1 rows can't be over 2 MB

type Row = { id: string; name: string; focus: string };
const toPerson = (row: Row): Person => ({ id: row.id, name: row.name, focus: JSON.parse(row.focus) });

export async function listPeople() {
  const { results } = await db().prepare('SELECT id, name, focus FROM people ORDER BY seq').all<Row>();
  return results.map(toPerson);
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

export function isJpeg(photo: ArrayBuffer) {
  const bytes = new Uint8Array(photo);
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** Returns null when the family is already at its limit. */
export async function addPerson(name: string, photo: ArrayBuffer) {
  const person: Person = { id: randomHex(8), name, focus: DEFAULT_FOCUS };
  const { meta } = await db()
    .prepare('INSERT INTO people (id, name, focus, photo) SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM people) < ?')
    .bind(person.id, name, JSON.stringify(person.focus), photo, MAX_PEOPLE)
    .run();
  return meta.changes ? person : null;
}

export async function updatePerson(id: string, changes: { name?: unknown; focus?: unknown }) {
  const row = await db()
    .prepare(
      `UPDATE people SET name = COALESCE(?, name), focus = COALESCE(?, focus)
       WHERE id = ? RETURNING id, name, focus`
    )
    .bind(cleanName(changes.name) || null, changes.focus ? JSON.stringify(cleanFocus(changes.focus)) : null, id)
    .first<Row>();
  return row && toPerson(row);
}

export async function removePerson(id: string) {
  const { meta } = await db().prepare('DELETE FROM people WHERE id = ?').bind(id).run();
  return meta.changes > 0;
}

export async function readPhoto(id: string) {
  const row = await db().prepare('SELECT photo FROM people WHERE id = ?').bind(id).first<{ photo: number[] }>();
  return row && new Uint8Array(row.photo);
}
