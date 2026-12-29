import { expect, it } from 'vitest';
import type { GameView } from '../lib/games/kit/types';
import { call, setUpDatabase } from './helpers';

setUpDatabase();

/** A real game with somebody drawing. */
async function drawing() {
  const { code, token } = await (await call('/play', { method: 'POST', json: { kind: 'sketch' } })).json();
  const send = async (json: Record<string, unknown>): Promise<GameView> => {
    const response = await call(`/play/${code}`, { method: 'POST', player: token, json });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body.room;
  };
  for (const name of ['Ann', 'Ben', 'Cat', 'Dan']) await send({ type: 'join', name });
  await send({ type: 'start' });
  let room = await send({ type: 'act', action: { type: 'go' } });
  room = await send({ type: 'act', as: room.game.drawer, action: { type: 'pick', index: 0 } });
  return { code, send, pen: room.game.pen as string, sheet: room.game.sheet as string };
}

const line = [['s', 1, 0, 1, 100, 100, 200, 200]];
const draw = async (json: Record<string, unknown>) => (await call('/sketch/strokes', { method: 'POST', json: { seq: 1, ms: 50, ops: line, ...json } })).status;
const watch = async (sheet: string, after = 0) => (await (await call(`/sketch/strokes?sheet=${sheet}&after=${after}`)).json()).b;

it('sends the drawing to other screens, once each', async () => {
  const { code, pen, sheet } = await drawing();
  expect(await draw({ code, pen })).toBe(200);
  expect(await draw({ code, pen })).toBe(200); // sent again after a bad connection
  expect(await draw({ code, pen, seq: 2 })).toBe(200);
  expect(await watch(sheet)).toEqual([[1, 50, line], [2, 50, line]]);
  expect(await watch(sheet, 1)).toEqual([[2, 50, line]]);
});

it('only lets the artist draw, and not while the game is paused', async () => {
  const { code, send, pen, sheet } = await drawing();
  expect(await draw({ code, pen: 'made-up' })).toBe(409);
  expect(await draw({ code, pen, ops: [['s', 'nonsense']] })).toBe(400);
  await send({ type: 'pause' });
  expect(await draw({ code, pen })).toBe(409);
  expect(await watch(sheet)).toEqual([]);
});
