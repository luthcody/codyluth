import { db, keepGoing } from '../cloudflare';
import { GameError, seat } from '../kit/store';
import { askText } from '../openai';
import { markSeen } from '../seen';
import { IDEAS } from './prompts';

/*
 * Keeps the ready-made ideas fresh. The rules can't see the database, so when someone opens
 * their "write something" step, their phone asks here for ideas instead. Every idea offered is
 * remembered, ones the family hasn't seen come first, and when those run low a small, cheap
 * language model writes more, through the shared helper that keeps spending under its limit.
 * When it can't be asked, or everything has been seen, the ideas offered longest ago come round.
 */

export const IDEAS_EACH = 3;
/** Write more once fewer unseen ideas than this are left: about three big games' worth. */
const LOW = 45;
const BATCH = 40;

type Row = { key: string; text: string; source: string; dealt_at: number | null };

const keyOf = (text: string) => text.toLowerCase();

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Every idea there is, with when this group was last offered it. The built-in ones are only in the table once offered. */
async function allIdeas(group: string) {
  const { results } = await db()
    .prepare(
      `SELECT i.key, i.text, i.source, s.dealt_at FROM telephone_ideas i
       LEFT JOIN seen_texts s ON s.group_id = ? AND s.deck = 'telephone' AND s.key = i.key`,
    )
    .bind(group)
    .all<Row>();
  const known = new Map(results.map((row) => [row.key, row]));
  for (const text of IDEAS) if (!known.has(keyOf(text))) known.set(keyOf(text), { key: keyOf(text), text, source: 'built-in', dealt_at: null });
  return [...known.values()];
}

/**
 * Picks ideas for one person: unseen ones at random, then, only if those run out, the ones
 * offered longest ago. They are remembered as offered straight away. Unseen ones are picked at
 * random so that two phones asking in the same moment rarely get the same.
 */
export async function dealIdeas(group: string, count = IDEAS_EACH, now = Date.now()) {
  const all = await allIdeas(group);
  const unseen = shuffle(all.filter((idea) => idea.dealt_at === null));
  const seen = all.filter((idea) => idea.dealt_at !== null).sort((a, b) => a.dealt_at! - b.dealt_at!);
  const dealt = [...unseen, ...seen].slice(0, count);
  await db().batch(
    dealt.flatMap((idea) => [
      db().prepare('INSERT OR IGNORE INTO telephone_ideas (key, text, source) VALUES (?, ?, ?)').bind(idea.key, idea.text, idea.source),
      markSeen(group, 'telephone', idea.key, now),
    ]),
  );
  return { ideas: dealt.map((idea) => idea.text), unseenLeft: Math.max(0, unseen.length - count) };
}

const INSTRUCTIONS = `You write prompts for a family drawing game. One person gets the prompt and has 20 seconds to draw it with a finger on a phone; the next person has to guess what it is. Players range from small children to grandparents, all in the same room.

Write ${BATCH} new prompts. Each one:
- is 3 to 7 words, lower case, with no full stop
- is a silly little scene with one or two things in it that anyone can picture and sketch quickly ("a cat driving a bus", "a snowman at the beach", "grandma on a skateboard")
- uses everyday animals, people, food, objects and places, with no brand names, famous people, film or game characters
- is kind and harmless: nothing about looks, weight, romance, alcohol, drugs, crime, weapons, illness, death, politics or religion

Make them different from each other and from every prompt in the list you are given, in subject as well as wording.`;

const SCHEMA = {
  type: 'object',
  properties: { prompts: { type: 'array', items: { type: 'string' } } },
  required: ['prompts'],
  additionalProperties: false,
};

/** Words that have no place in a game played with children and grandparents, whatever the model was told. */
const UNWELCOME = /\b(sex|sexy|kiss|kissing|naked|nude|drunk|beer|wine|booze|drugs?|smoking|vape|die|dies|dying|dead|death|kill|killing|murder|blood|jail|prison|fat|ugly|stupid|dumb|idiot|hate|divorce|god|church|president|gun|guns|knife|weapon|bomb)\b/i;

/** Tidies what the model wrote and throws out anything odd, unkind or already known. */
export function usable(prompts: unknown, known: Set<string>) {
  const kept: string[] = [];
  for (const prompt of Array.isArray(prompts) ? prompts : []) {
    if (typeof prompt !== 'string') continue;
    const text = prompt.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').toLowerCase();
    const words = text.split(' ').length;
    if (text.length < 8 || text.length > 48 || words < 2 || words > 8) continue;
    if (!/^[a-z][a-z ,'’-]*$/.test(text) || UNWELCOME.test(text)) continue;
    if (known.has(text)) continue;
    known.add(text);
    kept.push(text);
  }
  return kept;
}

/** Has a batch of new ideas written and kept for later games. Returns how many were added. */
export async function writeMoreIdeas(group: string) {
  const all = await allIdeas(group);
  const reply = await askText<{ prompts: string[] }>({
    instructions: INSTRUCTIONS,
    input: `Prompts the game already has:\n${all.map((idea) => `- ${idea.text}`).join('\n')}`,
    schema: SCHEMA,
    maxTokens: 1000,
  });
  const fresh = usable(reply?.prompts, new Set(all.map((idea) => idea.key)));
  if (!fresh.length) return 0;
  await db().batch(
    fresh.map((text) => db().prepare(`INSERT OR IGNORE INTO telephone_ideas (key, text, source) VALUES (?, ?, 'ai')`).bind(text, text)),
  );
  return fresh.length;
}

/** Ideas for someone playing Drawing Telephone in room `code`. Only a phone with a player in that game may ask. */
export async function ideasFor(group: string, code: string, token: string | null) {
  const here = token ? await seat(code, token) : null;
  if (!here?.players.length || here.kind !== 'telephone' || here.phase !== 'playing') throw new GameError('Join the game first.', 403);
  const { ideas, unseenLeft } = await dealIdeas(group);
  // Writing more takes a few seconds, so it's for the games after this one.
  if (unseenLeft < LOW) void keepGoing(writeMoreIdeas(group)).catch(() => undefined);
  return ideas;
}
