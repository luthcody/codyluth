// Where drawings live while a game is on. Strokes arrive several times a second, so they
// stay out of the room's own state: each batch is one small row, and screens ask only for
// the rows they haven't seen.

import { db } from '../cloudflare';
import { isInk, isSize } from '../ink';
import { tell } from '../live';

const MAX_BATCHES = 2500; // about twelve minutes of non-stop drawing
const MAX_OPS = 16;
const MAX_NUMBERS = 1200;
const KEEP_MS = 36 * 60 * 60 * 1000;
const PAGE = 300;

const whole = (value: unknown, low: number, high: number) => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;

/** Checks a batch from the browser and returns it as compact JSON, or null if anything is off. */
export function cleanOps(raw: unknown): string | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_OPS) return null;
  let numbers = 0;
  for (const op of raw) {
    if (!Array.isArray(op)) return null;
    if (op[0] === 'c' && op.length === 1) continue;
    if (op[0] === 'u' && op.length === 2 && whole(op[1], 0, 99999)) continue;
    if (op[0] !== 's' || op.length < 6 || op.length % 2) return null;
    if (!whole(op[1], 0, 99999) || !isInk(op[2]) || !isSize(op[3])) return null;
    numbers += op.length;
    if (numbers > MAX_NUMBERS) return null;
    for (let i = 4; i < op.length; i++) if (!whole(op[i], 0, 1000)) return null;
  }
  return JSON.stringify(raw);
}

/**
 * Adds a batch to the drawing of the turn being played in room `code`. Only whoever holds
 * that turn's pen may: the check is part of the same statement, so there's no gap between
 * checking and writing, and the room is never unpacked. Then it goes straight to every
 * screen that's watching. Returns false if it was refused.
 */
export async function addStrokes(code: string, pen: string, seq: number, ms: number, data: string, now = Date.now()) {
  const insert = db()
    .prepare(
      `INSERT INTO sketch_strokes (sheet, seq, ms, data, at)
       SELECT json_extract(state, '$.game.sheet'), ?, ?, ?, ? FROM rooms
       WHERE code = ? AND kind = 'sketch' AND phase = 'playing' AND paused = 0
         AND json_extract(state, '$.game.phase') = 'draw'
         AND json_extract(state, '$.game.pen') = ?
       ON CONFLICT (sheet, seq) DO UPDATE SET at = excluded.at
       RETURNING sheet`,
    )
    .bind(seq, ms, data, now, code, pen);
  if (seq > MAX_BATCHES) return false;
  // The first batch of a drawing also sweeps out drawings from games long finished.
  const [added] = await db().batch(
    seq === 1 ? [insert, db().prepare('DELETE FROM sketch_strokes WHERE at < ?').bind(now - KEEP_MS)] : [insert],
  );
  const sheet: string | undefined = added.results[0]?.sheet;
  if (sheet) tell(code, { topic: 'ink', sheet, seq, ms, ops: JSON.parse(data) });
  return !!sheet;
}

/** The batches of one drawing after `after`, as the JSON text to send: {"b":[[seq,ms,ops],...]}. */
export async function readStrokes(sheet: string, after: number) {
  const { results } = await db()
    .prepare('SELECT seq, ms, data FROM sketch_strokes WHERE sheet = ? AND seq > ? ORDER BY seq LIMIT ?')
    .bind(sheet, after, PAGE)
    .all<{ seq: number; ms: number; data: string }>();
  // The rows are already JSON, so they are joined as text instead of being unpacked and packed again.
  return `{"b":[${results.map((row) => `[${row.seq},${row.ms},${row.data}]`).join(',')}]}`;
}
