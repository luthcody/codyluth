import { db, keepGoing } from '../cloudflare';
import { actGame } from '../kit/engine';
import { GameError, loadRoom } from '../kit/store';
import { askText } from '../openai';
import { markSeen } from '../seen';
import { PROMPTS, cleanPrompt } from './prompts';
import { SPARES, State } from './types';

/*
 * Keeps the questions fresh. The rules can't see the database, so at the start of each game a
 * phone asks this to swap the game's questions for ones the family hasn't had. Every question a
 * game uses is remembered, and when the unused ones run low a small, cheap language model writes
 * more, through the shared helper that keeps the family's spending under its limit. When it can't
 * be asked, or everything has been used, the questions asked longest ago come round again.
 */

/** Write more once fewer unused questions than this are left: about three long games' worth. */
const LOW = 40;
const BATCH = 40;

type Row = { key: string; text: string; source: string; asked_at: number | null };

const keyOf = (text: string) => text.toLowerCase();

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Every question there is, with when this group last had it. The built-in ones are only in the table once used. */
async function allQuestions(group: string) {
  const { results } = await db()
    .prepare(
      `SELECT q.key, q.text, q.source, s.dealt_at AS asked_at FROM most_likely_questions q
       LEFT JOIN seen_texts s ON s.group_id = ? AND s.deck = 'most-likely' AND s.key = q.key`
    )
    .bind(group)
    .all<Row>();
  const known = new Map(results.map((row) => [row.key, row]));
  for (const text of PROMPTS) if (!known.has(keyOf(text))) known.set(keyOf(text), { key: keyOf(text), text, source: 'built-in', asked_at: null });
  return [...known.values()];
}

/**
 * Picks the questions for one game: unused ones in a random order, then, only if those run out,
 * the ones asked longest ago. The first `rounds` are remembered as asked. The rest are spares.
 */
export async function dealQuestions(group: string, rounds: number, now = Date.now()) {
  const all = await allQuestions(group);
  const unused = shuffle(all.filter((q) => q.asked_at === null));
  const used = all.filter((q) => q.asked_at !== null).sort((a, b) => a.asked_at! - b.asked_at!);
  const dealt = [...unused, ...used].slice(0, rounds + SPARES);
  await db().batch(
    dealt.slice(0, rounds).flatMap((q) => [
      db().prepare('INSERT OR IGNORE INTO most_likely_questions (key, text, source) VALUES (?, ?, ?)').bind(q.key, q.text, q.source),
      markSeen(group, 'most-likely', q.key, now),
    ])
  );
  return { questions: dealt.map((q) => q.text), unusedLeft: Math.max(0, unused.length - rounds) };
}

const INSTRUCTIONS = `You write questions for a family party game called "Who's Most Likely To". Each question finishes the sentence "Who's most likely to ..." and everyone votes for a family member, from small children to grandparents, all in the same room.

Write ${BATCH} new endings. Each one:
- is 3 to 10 words, lower case, with no full stop or question mark, and does not start with "who" or "most likely to"
- is a funny, harmless habit, mishap or daydream that a child and a grandparent would both laugh at ("burn dinner", "wave back at someone who was not waving at them", "talk to the dog like it is a person")
- could be true of anyone of any age, and needs no knowledge of this family
- is kind: nothing about looks, weight, age, intelligence, money troubles, romance, alcohol, drugs, crime, illness, death, politics or religion

Make them different from each other and from every ending in the list you are given, in subject as well as wording.`;

const SCHEMA = {
  type: 'object',
  properties: { endings: { type: 'array', items: { type: 'string' } } },
  required: ['endings'],
  additionalProperties: false,
};

/** Words that have no place in a game played with children and grandparents, whatever the model was told. */
const UNWELCOME = /\b(sex|sexy|kiss|naked|nude|drunk|beer|wine|booze|drugs?|smoke|vape|die|dies|dead|death|kill|murder|jail|prison|arrest|steal from|fat|ugly|stupid|dumb|idiot|hate|divorce|cheat on|affair|god|church|vote for|president|gun|weapon|bankrupt|broke)\b/i;

/** Tidies what the model wrote and throws out anything odd, unkind or already known. */
export function usable(endings: unknown, known: Set<string>) {
  const kept: string[] = [];
  for (const ending of Array.isArray(endings) ? endings : []) {
    const text = cleanPrompt(ending).toLowerCase();
    const words = text.split(' ').length;
    if (text.length < 8 || text.length > 70 || words < 2 || words > 12) continue;
    if (!/^[a-z][a-z ,'’-]*$/.test(text) || UNWELCOME.test(text)) continue;
    if (known.has(text)) continue;
    known.add(text);
    kept.push(text);
  }
  return kept;
}

/** Has a batch of new questions written and kept for later games. Returns how many were added. */
export async function writeMoreQuestions(group: string) {
  const all = await allQuestions(group);
  const reply = await askText<{ endings: string[] }>({
    instructions: INSTRUCTIONS,
    input: `Endings the game already has:\n${all.map((q) => `- ${q.text}`).join('\n')}`,
    schema: SCHEMA,
    maxTokens: 1200,
  });
  const fresh = usable(reply?.endings, new Set(all.map((q) => q.key)));
  if (!fresh.length) return 0;
  await db().batch(
    fresh.map((text) =>
      db().prepare(`INSERT OR IGNORE INTO most_likely_questions (key, text, source) VALUES (?, ?, 'ai')`).bind(text, text)
    )
  );
  return fresh.length;
}

type Room = { kind?: string; players: { id: string; token: string }[]; game: State | null };

/**
 * Gives the game a player has just started questions the family hasn't had. Any player's phone
 * can ask, and only the first one in each game gets anywhere.
 */
export async function freshenQuestions(code: string, token: string | null) {
  const { room, kind, group } = await loadRoom<Room>(code);
  const player = token ? room.players.find((p) => p.token === token) : null;
  if (kind !== 'most-likely' || !player || !room.game) throw new GameError('Join the game first.', 403);
  const act = (action: Record<string, unknown>) => actGame(code, token, { type: 'act', as: player.id, action });

  await act({ type: 'freshening' }); // refused unless this is the first ask of the game
  const { questions, unusedLeft } = await dealQuestions(group, room.game.rounds);
  await act({ type: 'freshened', questions });
  // Writing more takes a few seconds, so it's for the games after this one.
  if (unusedLeft < LOW) void keepGoing(writeMoreQuestions(group)).catch(() => undefined);
}
