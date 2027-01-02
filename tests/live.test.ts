import { beforeEach, expect, it } from 'vitest';
import { call, database, env, setUpDatabase } from './helpers';

setUpDatabase();

let sent: [string, any][] = [];
beforeEach(() => {
  sent = [];
  // Stands in for LiveRoom in worker.ts.
  (env as any).LIVE = {
    idFromName: (name: string) => name,
    get: (name: string) => ({
      fetch: async (_url: string, init: { body: string }) => {
        sent.push([name, JSON.parse(init.body)]);
      },
    }),
  };
  return () => delete (env as any).LIVE;
});

async function newGame(kind: string, names: string[]) {
  const { code, token } = await (await call('/play', { method: 'POST', json: { kind } })).json();
  const send = async (json: Record<string, unknown>) => {
    const response = await call(`/play/${code}`, { method: 'POST', player: token, json });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body.room;
  };
  for (const name of names) await send({ type: 'join', name });
  return { code, send };
}
const list = () => sent.filter(([name]) => name === 'LIST:family').length;

it('tells the list of running games about what it shows, and nothing else', async () => {
  const { send } = await newGame('sketch', ['Ann', 'Ben', 'Cat', 'Dan']);
  expect(list()).toBe(5); // started, and four people
  await send({ type: 'start' });
  expect(list()).toBe(6);
  await send({ type: 'act', action: { type: 'go' } });
  expect(list()).toBe(6);
  await send({ type: 'pause' });
  expect(list()).toBe(7);
  await send({ type: 'end' });
  expect(list()).toBe(8);
});

it('sends strokes along as they are drawn, but not ones that were refused', async () => {
  const { code, send } = await newGame('sketch', ['Ann', 'Ben', 'Cat', 'Dan']);
  await send({ type: 'start' });
  let room = await send({ type: 'act', action: { type: 'go' } });
  room = await send({ type: 'act', as: room.game.drawer, action: { type: 'pick', index: 0 } });
  const { pen, sheet } = room.game;
  const ops = [['s', 1, 0, 1, 100, 100, 200, 200]];
  const draw = (key: string, seq: number) => call('/sketch/strokes', { method: 'POST', json: { code, pen: key, seq, ms: 50, ops } });
  sent = [];
  await draw(pen, 1);
  await draw(pen, 2);
  await draw('made-up', 3);
  expect(sent).toEqual([1, 2].map((seq) => [code, { topic: 'ink', sheet, seq, ms: 50, ops }]));
});

it('says when to look again, and moves on only once when every screen asks together', async () => {
  const { code, send } = await newGame('sketch', ['Ann', 'Ben', 'Cat', 'Dan']);
  await send({ type: 'start' });
  const room = await send({ type: 'act', action: { type: 'go' } });
  expect(room.next).toBeGreaterThan(room.now);
  expect((await send({ type: 'pause' })).next).toBeNull();
  const before = (await send({ type: 'resume' })).version;
  // Time runs out.
  await database.prepare(`UPDATE rooms SET state = json_set(state, '$.clock.behind', json_extract(state, '$.clock.behind') - 60000) WHERE code = ?`).bind(code).run();
  sent = [];
  const seen = await Promise.all(Array.from({ length: 8 }, async () => (await (await call(`/play/${code}`)).json()).room));
  expect(seen.map((r) => r.version)).toEqual(Array(8).fill(before + 1));
  expect(sent.filter(([, news]) => news.topic === 'room')).toHaveLength(1);
});
