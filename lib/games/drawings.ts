// Drawings for the TV screensaver. Anyone signed in can draw one on their phone; the TV
// shows the newest ones, each with the face of whoever drew it.

import { db, randomHex } from './cloudflare';
import { isInk, isSize } from './ink';
import { cleanName, getPerson } from './people';
import { Person } from './types';

/** The TV shows the newest drawings. Older ones make room. */
export const MAX_DRAWINGS = 60;
export const MAX_STROKES = 400;
/** Every number in a drawing counts, which keeps one well under 150 KB. */
export const MAX_NUMBERS = 30000;
export const MAX_TITLE = 40;

/** A drawing without its lines. `by` is null for a guest, or someone no longer in the family photos. */
export type Drawing = { id: string; name: string; title: string; at: number; by: Person | null };

const whole = (value: unknown, low: number, high: number) => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;

/** Checks a drawing from the browser and returns it as compact JSON, or null if anything is off. */
export function cleanStrokes(raw: unknown): string | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_STROKES) return null;
  let numbers = 0;
  for (const stroke of raw) {
    if (!Array.isArray(stroke) || stroke.length < 4 || stroke.length % 2) return null;
    numbers += stroke.length;
    if (numbers > MAX_NUMBERS) return null;
    if (!isInk(stroke[0]) || !isSize(stroke[1])) return null;
    for (let i = 2; i < stroke.length; i++) if (!whole(stroke[i], 0, 1000)) return null;
  }
  return JSON.stringify(raw);
}

type Row = { id: string; name: string; title: string; at: number; person_id: string | null; person_name: string | null; focus: string | null; version: number | null };

/** The newest drawings first. */
export async function listDrawings(group: string): Promise<Drawing[]> {
  const { results } = await db()
    .prepare(
      `SELECT d.id, d.name, d.title, d.at, p.id AS person_id, p.name AS person_name, p.focus, p.version
       FROM drawings d LEFT JOIN people p ON p.id = d.person_id AND p.group_id = d.group_id
       WHERE d.group_id = ? ORDER BY d.at DESC, d.id LIMIT ?`,
    )
    .bind(group, MAX_DRAWINGS)
    .all<Row>();
  return results.map((row) => ({
    id: row.id,
    // Someone who has since changed their name is shown under the new one.
    name: row.person_name || row.name,
    title: row.title,
    at: row.at,
    by: row.person_id ? { id: row.person_id, name: row.person_name || row.name, focus: JSON.parse(row.focus || 'null'), version: row.version || 1 } : null,
  }));
}

/**
 * Saves a drawing. The artist is someone in the group's photos (`personId`) or a guest with just a name.
 * Returns null when that person isn't in the photos any more and no name came with them.
 */
export async function addDrawing(group: string, artist: { personId?: unknown; name?: unknown }, title: unknown, strokes: string, now = Date.now()): Promise<Drawing | null> {
  const by = await getPerson(group, artist.personId);
  const name = by?.name || cleanName(artist.name);
  if (!name) return null;
  const drawing: Drawing = { id: randomHex(8), name, title: cleanName(title, MAX_TITLE), at: now, by };
  await db().batch([
    db().prepare('INSERT INTO drawings (id, person_id, name, title, strokes, at, group_id) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(drawing.id, by?.id || null, name, drawing.title, strokes, now, group),
    db().prepare('DELETE FROM drawings WHERE group_id = ?1 AND id NOT IN (SELECT id FROM drawings WHERE group_id = ?1 ORDER BY at DESC, id LIMIT ?2)').bind(group, MAX_DRAWINGS),
  ]);
  return drawing;
}

/** One drawing's lines, as the JSON text they were saved as. Null if it has been removed. */
export async function readStrokes(group: string, id: string) {
  const row = await db().prepare('SELECT strokes FROM drawings WHERE id = ? AND group_id = ?').bind(id, group).first<{ strokes: string }>();
  return row && row.strokes;
}

export async function removeDrawing(group: string, id: string) {
  return (await db().prepare('DELETE FROM drawings WHERE id = ? AND group_id = ?').bind(id, group).run()).meta.changes > 0;
}
