import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FibsState, FibsView } from '../lib/games/fibs/game';
import type { GameView } from '../lib/games/kit/types';
import { call, database, env, setUpDatabase } from './helpers';

setUpDatabase();
afterEach(() => vi.restoreAllMocks());

const NAMES = ['Ann', 'Bob', 'Cy', 'Dee'];

async function send(code: string, token: string | null, json: Record<string, unknown>) {
  const response = await call(`/play/${code}`, { method: 'POST', player: token, json });
  const { room, token: next, error } = await response.json();
  return { status: response.status, error, token: next as string, room: room as GameView<FibsView> };
}
const see = async (code: string, token: string | null = null): Promise<GameView<FibsView>> =>
  (await (await call(`/play/${code}`, { player: token })).json()).room;
const stored = async (code: string) =>
  JSON.parse((await database.prepare('SELECT state FROM rooms WHERE code = ?').bind(code).first<{ state: string }>())!.state).game as FibsState;
const sort = (code: string, token: string | null, cookie?: null) => call(`/fibs/${code}/sort`, { method: 'POST', player: token, cookie });

/** Four people on one phone, with the round's fibs in and the vote about to start. */
async function fibbed(fibs: string[]) {
  const { code, token } = await (await call('/play', { method: 'POST', json: { kind: 'fibs' } })).json();
  let room = (await send(code, token, { type: 'join', name: NAMES[0] })).room;
  for (const name of NAMES.slice(1)) room = (await send(code, token, { type: 'join', name })).room;
  await see(code, token);
  room = (await send(code, token, { type: 'start' })).room;
  const ids = room.players.map((p) => p.id);
  const act = (as: string, action: Record<string, unknown>) => send(code, token, { type: 'act', as, action });
  for (const mine of room.game!.mine) {
    room = (await act(mine.id, { type: 'confess', questionId: mine.offers[0].id, text: `truth of ${mine.id}` })).room;
  }
  const writers = ids.filter((id) => id !== room.game!.subject);
  for (const [i, id] of writers.entries()) room = (await act(id, { type: 'fib', text: fibs[i] })).room;
  expect(room.game!.phase).toBe('sort');
  return { code, token, room, writers, act };
}

/** Stands in for OpenAI, and keeps what it was sent. */
function openAi(groups: number[][] | null) {
  env.OPENAI_API_KEY = 'made-up';
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    groups
      ? Response.json({
          status: 'completed',
          output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ groups }) }] }],
          usage: { input_tokens: 300, output_tokens: 20 },
        })
      : Response.json({ error: 'no' }, { status: 500 }),
  );
}

describe('sorting the answers before a vote', () => {
  it('asks once, sends no names or tokens, and makes one option of the answers that match', async () => {
    const { code, token, writers } = await fibbed(['Dancing', 'She dances', 'Fishing']);
    const asked = openAi([[2, 3]]);
    expect(await (await sort(code, token)).json()).toEqual({ ok: true });
    expect(asked).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(asked.mock.calls[0][1]!.body as string);
    expect(sent.input).toContain('2. Dancing\n3. She dances\n4. Fishing');
    for (const secret of [...NAMES, token, code]) expect(sent.input).not.toContain(secret);

    const room = await see(code, token);
    expect(room.game!.phase).toBe('vote');
    expect(room.game!.options!.map((o) => o.text)).toContain('DANCING');
    expect(room.game!.options!.map((o) => o.text)).not.toContain('SHE DANCES');
    const state = await stored(code);
    expect([...state.options.find((o) => o.text === 'DANCING')!.by].sort()).toEqual(writers.slice(0, 2).sort());

    // A second ask, from any phone, changes nothing and costs nothing.
    expect((await sort(code, token)).status).toBe(200);
    expect(asked).toHaveBeenCalledTimes(1);
    const usage = await database.prepare("SELECT count FROM openai_usage WHERE kind = 'text'").first<{ count: number }>();
    expect(usage?.count).toBe(1);
  });

  it('is only for the family and for players of that game', async () => {
    const { code, token } = await fibbed(['Dancing', 'She dances', 'Fishing']);
    const asked = openAi([[2, 3]]);
    expect((await sort(code, token, null)).status).toBe(401);
    await sort(code, 'not-a-token');
    await sort(code, null);
    await sort('ZZZZ', token);
    expect(asked).not.toHaveBeenCalled();
    expect((await stored(code)).sort!.asked).toBe(false);
  });

  it('goes on with the plain list when the model is away or has no key', async () => {
    const first = await fibbed(['Dancing', 'She dances', 'Fishing']);
    await sort(first.code, first.token);
    expect((await see(first.code, first.token)).game).toMatchObject({ phase: 'vote' });
    expect((await see(first.code, first.token)).game!.options).toHaveLength(4);

    const second = await fibbed(['Dancing', 'She dances', 'Fishing']);
    openAi(null);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await sort(second.code, second.token);
    expect((await see(second.code, second.token)).game!.options).toHaveLength(4);
  });
});
