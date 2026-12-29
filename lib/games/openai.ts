import { db, openAi } from './cloudflare';

/*
 * Everything the games ask of OpenAI goes through here, so the total stays under the family's
 * $25 limit. Money is counted in millionths of a dollar.
 */
const DOLLAR = 1_000_000;

const LIMITS = {
  cartoon: { perDay: 50, perMonth: 20 * DOLLAR, estimate: 0.08 * DOLLAR, input: 8, output: 30 },
  text: { perDay: 500, perMonth: 2 * DOLLAR, estimate: 0.0005 * DOLLAR, input: 0.1, output: 0.5 },
}; // input and output are dollars per million tokens, from OpenAI's prices in December 2026

const TEXT_MODEL = 'gpt-6-luna'; // the cheapest one
const TEXT_TIMEOUT_MS = 8000;

export const hasKey = () => openAi().key !== '';

export class OverBudget extends Error {}

type Usage = { input_tokens?: number; output_tokens?: number };

/**
 * Makes one paid request. A typical price is set aside before asking, so sending many at once can't
 * beat the limit, and is swapped for the real price afterwards.
 */
export async function pay(kind: keyof typeof LIMITS, path: string, init: RequestInit) {
  const { perDay, perMonth, estimate, input, output } = LIMITS[kind];
  const day = new Date().toISOString().slice(0, 10);
  const allowed = await db()
    .prepare(
      `INSERT INTO openai_usage (day, kind, count, cost)
       SELECT ?1, ?2, 1, ?3
       WHERE (SELECT COALESCE(SUM(cost), 0) FROM openai_usage WHERE kind = ?2 AND day >= ?4) + ?3 <= ?5
       ON CONFLICT (day, kind) DO UPDATE SET count = count + 1, cost = cost + ?3 WHERE count < ?6
       RETURNING count`
    )
    .bind(day, kind, estimate, `${day.slice(0, 7)}-01`, perMonth, perDay)
    .first();
  if (!allowed) throw new OverBudget();

  const adjust = (count: number, cost: number) =>
    db()
      .prepare('UPDATE openai_usage SET count = count + ?, cost = cost + ? WHERE day = ? AND kind = ?')
      .bind(count, Math.round(cost), day, kind)
      .run();

  const { key, url } = openAi();
  const response = await fetch(url + path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` } });
  if (!response.ok) {
    await adjust(-1, -estimate); // OpenAI doesn't charge for these
    return { response, body: null };
  }
  const body = (await response.json()) as any;
  const usage: Usage | undefined = body.usage;
  if (usage) await adjust(0, (usage.input_tokens || 0) * input + (usage.output_tokens || 0) * output - estimate);
  return { response, body };
}

/**
 * Asks a small, cheap text model for an answer in a fixed shape. Returns null if there's no key, the
 * month's money for text is spent, or anything goes wrong, so always have built-in content to use instead.
 *
 * It can take a few seconds, so don't call it while saving a room, or on every poll. Ask for a batch at once
 * (a whole game's prompts, say) instead of one at a time. Never include the family code or a photo.
 *
 * `schema` is the JSON schema of an object. Every object in it needs `additionalProperties: false` and all
 * of its properties listed in `required`. Check what comes back like anything else from outside.
 */
export async function askText<T>(ask: {
  instructions: string;
  input: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<T | null> {
  if (!hasKey()) return null;
  try {
    const { response, body } = await pay('text', '/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: TEXT_MODEL,
        instructions: ask.instructions,
        input: ask.input.slice(0, 6000),
        reasoning: { effort: 'none' },
        max_output_tokens: Math.min(ask.maxTokens || 600, 2000),
        store: false,
        text: { format: { type: 'json_schema', name: 'answer', strict: true, schema: ask.schema } },
      }),
      signal: AbortSignal.timeout(TEXT_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error('OpenAI refused a text request:', response.status, await response.text());
      return null;
    }
    if (body.status !== 'completed') return null;
    const parts = body.output.flatMap((item: any) => (item.type === 'message' ? item.content : []));
    const text = parts.find((part: any) => part.type === 'output_text')?.text;
    return text ? JSON.parse(text) : null;
  } catch (error) {
    if (!(error instanceof OverBudget)) console.error('A text request failed:', error);
    return null;
  }
}
