import { Buffer } from 'node:buffer';
import { db } from './cloudflare';
import { OverBudget, hasKey, pay } from './openai';
import { CARTOON_TIMEOUT_MS, MAX_PHOTO_BYTES, findPerson, isJpeg } from './people';

const MODEL = 'gpt-image-2.6-sunburst';
const SIZE = '832x1040'; // the same 4:5 shape as the first family cartoons
const DRAWING_TIMEOUT_MS = 170 * 1000;

const STYLE = `a clean cartoon portrait: bold, even black ink outlines; flat colors with two or three hard-edged
shadow shapes and small highlights; hair drawn as chunky inked strands; a very light paper grain; and a plain,
empty, pale cream background (#FDEDD6) with no border, text or props`;

const LIKENESS = `Keep this exact person recognizable: the same face shape, features, age, skin tone, hair, facial hair,
glasses, expression and clothing. Do not make them younger, slimmer or more glamorous. Show one person only, head and
shoulders, facing the way they do in the photo, centered, with the whole head and hair in view and a little space above.
If the photo has other people in it, draw only the most prominent one.`;

const prompt = (examples: number) =>
  examples
    ? `Redraw the person in image 1 as ${STYLE}.\n${LIKENESS}\n${
        examples > 1 ? 'Images 2 and 3 are' : 'Image 2 is'
      } only a style example, showing someone else. Match its line weight, shading, coloring, background and framing exactly, but copy nothing about who is in it: no features, hair or clothes.`
    : `Redraw the person in this photo as ${STYLE}.\n${LIKENESS}`;

/**
 * A problem to show on the photo page. The status tells it what to do next:
 * 409 leave this one alone, 422 this photo failed, 429 try again shortly, 503 stop drawing for now.
 */
export class CartoonError extends Error {
  constructor(message: string, public status: 404 | 409 | 422 | 429 | 503) {
    super(message);
  }
}

export const cartoonsReady = hasKey;

// Screens keep each version of a picture for a week, so anything that changed since then is worth mentioning.
const CHANGES_MS = 8 * 24 * 60 * 60 * 1000;
// How long a new photo counts as being drawn while it waits its turn.
const QUEUE_MS = 10 * 60 * 1000;

/** A group's pictures that changed lately: their version, and whether a cartoon is on its way. */
export async function listChanges(group: string): Promise<[id: string, version: number, drawing: boolean][]> {
  const now = Date.now();
  const { results } = await db()
    .prepare('SELECT id, version, cartoon, cartoon_at FROM people WHERE group_id = ? AND cartoon_at > ?')
    .bind(group, now - CHANGES_MS)
    .all<{ id: string; version: number; cartoon: string; cartoon_at: number }>();
  const ready = cartoonsReady();
  return results.map(({ id, version, cartoon, cartoon_at }) => {
    const patience = cartoon === 'working' ? CARTOON_TIMEOUT_MS : cartoon === 'waiting' && ready ? QUEUE_MS : 0;
    return [id, version, now - cartoon_at < patience];
  });
}

const fromHex = (hex: string) => new Blob([Buffer.from(hex, 'hex')], { type: 'image/jpeg' });

async function problemFrom(response: Response) {
  const { error } = (await response.json().catch(() => ({}))) as any;
  console.error('OpenAI refused a drawing:', response.status, error?.code, error?.message);
  if (response.status === 401) return new CartoonError("OpenAI didn't accept the key. Check OPENAI_API_KEY.", 503);
  if (response.status === 403) {
    return new CartoonError('OpenAI wants the account verified before it will draw. See its organization settings.', 503);
  }
  if (/quota|billing/.test(`${error?.code} ${error?.type}`)) {
    return new CartoonError('Cartoons are paused: the OpenAI account has reached its spending limit or run out of credit.', 503);
  }
  if (response.status === 429) return new CartoonError('OpenAI is busy. Trying again shortly.', 429);
  if (/moderation|safety/.test(`${error?.code} ${error?.type}`)) {
    return new CartoonError("OpenAI wouldn't draw that photo. Try a different one.", 422);
  }
  return new CartoonError("That cartoon didn't work. Try again.", 422);
}

/** Has OpenAI redraw one photo, and returns the cartoon as hex text. */
async function redraw(id: string) {
  // Hex text is far cheaper to read here than D1's usual lists of numbers.
  const [original, examples] = await db().batch([
    db().prepare('SELECT hex(photo) AS photo FROM person_originals WHERE person_id = ?').bind(id),
    // The first cartoons that were added ready-made set the style, for every group. They only go
    // to OpenAI, as an example to draw like. Nobody in another group gets to see them.
    db()
      .prepare(
        `SELECT hex(photo) AS photo FROM people
         WHERE cartoon = 'done' AND id <> ? AND id NOT IN (SELECT person_id FROM person_originals)
         ORDER BY seq LIMIT 2`
      )
      .bind(id),
  ]);
  const body = new FormData();
  body.append('model', MODEL);
  body.append('prompt', prompt(examples.results.length));
  body.append('size', SIZE);
  body.append('quality', 'medium');
  body.append('output_format', 'jpeg');
  body.append('output_compression', '88');
  [...original.results, ...examples.results].forEach((row, i) =>
    body.append('image[]', fromHex(row.photo), i ? `style-${i}.jpg` : 'person.jpg')
  );

  const { response, body: drawn } = await pay('cartoon', '/images/edits', {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(DRAWING_TIMEOUT_MS),
  }).catch((error) => {
    if (!(error instanceof OverBudget)) throw error;
    throw new CartoonError("Cartoons are paused: that's as many as we allow for now. The rest can be drawn another day.", 503);
  });
  if (!response.ok) throw await problemFrom(response);
  const cartoon = Buffer.from(drawn.data?.[0]?.b64_json || '', 'base64');
  if (!isJpeg(cartoon.subarray(0, 3)) || cartoon.length > MAX_PHOTO_BYTES) {
    throw new CartoonError("That cartoon didn't work. Try again.", 422);
  }
  return cartoon.toString('hex');
}

/** Turns someone's photo into a cartoon. Their photo stays in the games until it's ready. */
export async function drawCartoon(group: string, id: string) {
  if (!cartoonsReady()) throw new CartoonError("Cartoons aren't switched on yet.", 503);
  if (!(await findPerson(group, id))) throw new CartoonError('That person was already removed.', 404);
  const now = Date.now();
  const [, claimed] = await db().batch([
    db().prepare('INSERT OR IGNORE INTO person_originals SELECT id, photo FROM people WHERE id = ?').bind(id),
    db()
      .prepare(
        `UPDATE people SET cartoon = 'working', cartoon_at = ?1
         WHERE id = ?2 AND (cartoon <> 'working' OR cartoon_at < ?3) RETURNING id`
      )
      .bind(now, id, now - CARTOON_TIMEOUT_MS),
  ]);
  if (!claimed.results.length) {
    throw (await findPerson(group, id))
      ? new CartoonError('That one is already being drawn.', 409)
      : new CartoonError('That person was already removed.', 404);
  }

  // Only touches this attempt, in case someone has since gone back to the photo.
  const mine = `WHERE id = ? AND cartoon = 'working' AND cartoon_at = ?`;
  try {
    const cartoon = await redraw(id);
    await db()
      .prepare(`UPDATE people SET photo = unhex(?), cartoon = 'done', version = version + 1 ${mine}`)
      .bind(cartoon, id, now)
      .run();
  } catch (error) {
    const known = error instanceof CartoonError;
    if (!known) console.error('Drawing a cartoon failed:', error);
    const status = known && error.status !== 422 ? 'waiting' : 'failed';
    // If drawing has stopped for now, it no longer counts as being in the queue.
    const since = known && error.status === 503 ? now - QUEUE_MS : now;
    await db().prepare(`UPDATE people SET cartoon = ?, cartoon_at = ? ${mine}`).bind(status, since, id, now).run();
    throw known ? error : new CartoonError("That cartoon didn't work. Try again.", 422);
  }
  return findPerson(group, id);
}

/** Goes back to the photo as it was added. */
export async function keepPhoto(group: string, id: string) {
  await db()
    .prepare(
      `UPDATE people SET cartoon = 'off', cartoon_at = ?, version = version + 1,
         photo = COALESCE((SELECT photo FROM person_originals WHERE person_id = people.id), photo)
       WHERE id = ? AND group_id = ?`
    )
    .bind(Date.now(), id, group)
    .run();
  return findPerson(group, id);
}
