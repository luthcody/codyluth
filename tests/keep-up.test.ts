import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Listener = { news(news: any): void; status(connected: boolean): void };
const wire = vi.hoisted(() => ({ listener: null as null | Listener }));
vi.mock('../app/games/kit/live', () => ({
  listen: (_code: string, listener: Listener) => {
    wire.listener = listener;
    return () => (wire.listener = null);
  },
}));
import { Found, KeepUp, keepUp } from '../app/games/kit/keep-up';

let page: EventTarget & { hidden: boolean };
let keeper: KeepUp;
let game: Found;
let looks: number;
let reachable: boolean;

beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', page);
  game = { version: 1 };
  looks = 0;
  reachable = true;
  keeper = keepUp('ABCD', async () => {
    looks += 1;
    if (!reachable) return false;
    const found = { ...game };
    await new Promise((resolve) => setTimeout(resolve, 20));
    keeper.saw(found);
    return true;
  });
});
afterEach(() => {
  keeper.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const during = async (ms: number) => {
  const before = looks;
  await wait(ms);
  return looks - before;
};
const connect = async () => {
  wire.listener!.status(true);
  wire.listener!.news({ topic: 'back' });
  await wait(100);
};

it('looks often without live news, and rarely but at least every 20 seconds with it', async () => {
  expect(await during(30_000)).toBeGreaterThanOrEqual(19);
  await connect();
  for (let i = 0; i < 5; i++) expect(await during(20_000)).toBeGreaterThanOrEqual(1);
  expect(await during(60_000)).toBeLessThanOrEqual(5);
  wire.listener!.status(false);
  expect(await during(30_000)).toBeGreaterThanOrEqual(9); // slower after a quiet minute
});

it('looks at once when something changed, and only for news it needs', async () => {
  await wait(100);
  await connect();
  game = { version: 2 };
  wire.listener!.news({ topic: 'room', version: 2 });
  expect(await during(50)).toBe(0); // it had already started
  expect(looks).toBe(3);
  wire.listener!.news({ topic: 'room', version: 2 });
  wire.listener!.news({ topic: 'ink', sheet: 'x', seq: 1, ms: 1, ops: [] });
  expect(await during(1000)).toBe(0);
});

it('looks again when news comes in that the answer on its way is too old for', async () => {
  await wait(100);
  await connect();
  game = { version: 2 };
  wire.listener!.news({ topic: 'room', version: 2 });
  await wait(5);
  game = { version: 3 };
  wire.listener!.news({ topic: 'room', version: 3 });
  expect(await during(100)).toBe(1);
  expect(await during(5000)).toBe(0);
});

it('looks when time runs out in the game, also when a move brought the new deadline', async () => {
  await wait(100);
  await connect();
  keeper.saw({ version: 2, nextIn: 5000 });
  expect(await during(4900)).toBe(0);
  game = { version: 3 };
  expect(await during(600)).toBe(1);
  expect(await during(5000)).toBe(0);
});

it('tries often while the game is out of reach, even with live news', async () => {
  await wait(100);
  await connect();
  reachable = false;
  keeper.now();
  expect(await during(10_000)).toBeGreaterThanOrEqual(5);
});

it('does nothing in the background, and looks as soon as it is back', async () => {
  await wait(100);
  await connect();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  game = { version: 2 };
  wire.listener!.news({ topic: 'room', version: 2 });
  expect(await during(60_000)).toBe(0);
  page.hidden = false;
  const before = looks;
  page.dispatchEvent(new Event('visibilitychange'));
  expect(looks).toBe(before + 1);
});
