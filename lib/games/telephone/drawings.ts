// Where Drawing Telephone keeps its drawings. Unlike Sketch and Guess nobody watches these
// being made, so a phone sends the whole drawing once, when it's finished.

import { db } from '../cloudflare';
import { isInk, isSize } from '../ink';

const MAX_STROKES = 400;
const MAX_NUMBERS = 30000;
const KEEP_MS = 36 * 60 * 60 * 1000;

const whole = (value: unknown, low: number, high: number) => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;

/**
 * Checks a drawing from the browser and returns it as compact JSON, or null if anything is off.
 * It is a list of strokes in the form Sketch and Guess uses: ['s', number, ink, size, x, y, x, y, ...].
 */
export function cleanDrawing(raw: unknown): string | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_STROKES) return null;
  let numbers = 0;
  for (const op of raw) {
    if (!Array.isArray(op) || op[0] !== 's' || op.length < 6 || op.length % 2) return null;
    if (!whole(op[1], 0, 99999) || !isInk(op[2]) || !isSize(op[3])) return null;
    numbers += op.length;
    if (numbers > MAX_NUMBERS) return null;
    for (let i = 4; i < op.length; i++) if (!whole(op[i], 0, 1000)) return null;
  }
  return JSON.stringify(raw);
}

/**
 * Saves the drawing for the step that `pen` belongs to in room `code`. The pen is looked up
 * in the same statement that writes, so only the phone that was handed it can save, and only
 * while that step is still open. Sending again replaces the drawing. Returns false if refused.
 */
export async function saveDrawing(code: string, pen: string, data: string, now = Date.now()) {
  const path = `$.game.pens.${pen}`;
  const [saved] = await db().batch([
    db()
      .prepare(
        `INSERT INTO telephone_drawings (sheet, code, data, at)
         SELECT json_extract(state, ?1), code, ?2, ?3 FROM rooms
         WHERE code = ?4 AND kind = 'telephone' AND phase = 'playing' AND json_extract(state, ?1) IS NOT NULL
         ON CONFLICT (sheet) DO UPDATE SET data = excluded.data, at = excluded.at`,
      )
      .bind(path, data, now, code),
    db().prepare('DELETE FROM telephone_drawings WHERE at < ?').bind(now - KEEP_MS),
  ]);
  return saved.meta.changes > 0;
}

/** One drawing as the JSON text to send: {"ops":[...]}, or null if there's no such drawing. */
export async function readDrawing(sheet: string) {
  const row = await db().prepare('SELECT data FROM telephone_drawings WHERE sheet = ?').bind(sheet).first<{ data: string }>();
  return row ? `{"ops":${row.data}}` : null;
}
