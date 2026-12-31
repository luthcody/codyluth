// Carries a drawing between screens. The artist's phone sends what it drew a few times a
// second, and it reaches every other screen as live news. A screen that isn't connected, or
// that missed something, asks for what it hasn't seen yet with plain requests.

import { listen } from '../kit/live';
import { Ink, Op } from './ink';

const URL = '/api/games/sketch/strokes';
const SEND_EVERY_MS = 260;
const LIVE_CHECK_MS = 5000; // while strokes come in as live news, in case one got lost

type Batch = [seq: number, ms: number, ops: Op[]];

async function fetchBatches(sheet: string, after: number, signal?: AbortSignal): Promise<Batch[]> {
  const response = await fetch(`${URL}?sheet=${sheet}&after=${after}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()).b;
}

/** Everything drawn on a sheet so far. */
export async function fetchDrawing(sheet: string, signal?: AbortSignal) {
  const all: Batch[] = [];
  for (let page = 0; page < 12; page++) {
    const more = await fetchBatches(sheet, all.length ? all[all.length - 1][0] : 0, signal);
    all.push(...more);
    if (more.length < 300) break;
  }
  return all;
}

/** Strokes that may not have reached the server: the batch on its way, and what waits behind it. */
export type Unsent = { batch: { seq: number; ms: number; ops: Op[] } | null; next: number; waiting: Op[] };

/**
 * What is still missing after the page was loaded again, when the server has everything up to
 * batch `last`. The batch that was on its way must go again exactly as it was, because the
 * first one may yet arrive. `waiting` may be older than `last`, and is then already there.
 */
export function stillUnsent(saved: Unsent | null, last: number): Unsent {
  const batch = saved?.batch && saved.batch.seq === last + 1 ? saved.batch : null;
  const next = last + (batch ? 2 : 1);
  return { batch, next, waiting: saved && saved.next === next ? saved.waiting : [] };
}

export type Sender = {
  push(op: Op): void;
  /** Null when everything has arrived. */
  unsent(): Unsent | null;
  stop(): void;
};

/** How many of the waiting changes the server takes in one go: up to 16 of them, and 1200 numbers. */
function fits(waiting: Op[]) {
  let count = 0;
  for (let numbers = 0; count < Math.min(12, waiting.length); count++) {
    numbers += waiting[count].length;
    if (count && numbers > 1100) break;
  }
  return count;
}

/**
 * Sends the artist's strokes in order, one request at a time. A batch that fails is sent
 * again with the same number, so nothing is lost or doubled on a shaky connection. It starts
 * with whatever was still `left` before the page was loaded again. `onSent` is told of each arrival.
 */
export function createSender(code: string, pen: string, left: Unsent, onSent: () => void, onRefused: () => void): Sender {
  const waiting: Op[] = left.waiting.slice();
  let batch = left.batch;
  let seq = batch ? batch.seq : left.next;
  let stopped = false;
  let sending = false;
  let since = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = async () => {
    timer = undefined;
    if (sending || stopped || (!batch && !waiting.length)) return;
    sending = true;
    if (!batch) {
      const now = performance.now();
      batch = { seq, ms: Math.min(1500, Math.round(now - since)), ops: waiting.splice(0, fits(waiting)) };
      since = now;
    }
    const body = JSON.stringify({ code, pen, ...batch });
    for (let attempt = 0; !stopped; attempt++) {
      try {
        const response = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });
        if (response.ok) break;
        if (response.status === 409 || response.status === 400 || response.status === 401) {
          stopped = true;
          onRefused();
          return;
        }
      } catch {
        // No connection for a moment: try again below.
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(2000, 300 * (attempt + 1))));
    }
    seq += 1;
    batch = null;
    sending = false;
    onSent();
    if (waiting.length) timer = setTimeout(flush, 60);
  };

  if (batch || waiting.length) timer = setTimeout(flush, 0);

  return {
    unsent: () => (!stopped && (batch || waiting.length) ? { batch, next: seq + (batch ? 1 : 0), waiting } : null),
    push(op) {
      if (stopped) return;
      // The clock for a batch starts with its first movement, so pauses between strokes aren't replayed.
      if (!waiting.length && !sending) since = performance.now();
      const lastOp = waiting[waiting.length - 1];
      // More of the same stroke joins the batch already waiting.
      if (op[0] === 's' && lastOp && lastOp[0] === 's' && lastOp[1] === op[1] && lastOp.length < 400) lastOp.push(...op.slice(4));
      else waiting.push(op);
      if (!timer && !sending) timer = setTimeout(flush, SEND_EVERY_MS);
    },
    stop() {
      // Whatever is left goes out as a last batch; the server refuses it if the turn has ended.
      if (timer) clearTimeout(timer);
      flush();
    },
  };
}

/**
 * Keeps a pad up to date with a drawing someone else is making in game `code`. `quick` is for
 * the TV, which everyone is watching; without live news, phones ask a little less often.
 * Returns a function that stops it.
 */
export function watchDrawing(code: string, sheet: string, ink: Ink, options: { quick: boolean; live: () => boolean }) {
  const controller = typeof AbortController === 'undefined' ? null : new AbortController();
  let stopped = false;
  let connected = false;
  let asking = false;
  let askAgain = false;
  let after = 0;
  let first = true;
  let lastNew = 0;
  let timer: ReturnType<typeof setTimeout>;

  const add = ([seq, ms, ops]: Batch) => {
    if (seq <= after) return;
    after = seq;
    lastNew = Date.now();
    // What was drawn before this screen arrived is simply shown; after that it's played live.
    if (first) ops.forEach((op) => ink.draw(op));
    else ink.feed(ms, ops);
  };

  const poll = async () => {
    clearTimeout(timer);
    asking = true;
    askAgain = false;
    let got = 0;
    let failed = false;
    try {
      const batches = await fetchBatches(sheet, after, controller?.signal);
      if (stopped) return;
      got = batches.length;
      batches.forEach(add);
      first = false;
    } catch {
      if (stopped) return;
      failed = true;
    }
    asking = false;
    if (askAgain && !failed) return poll();
    // The turn is over and nothing more is coming.
    if (!options.live() && !got && !first) return unlisten();
    timer = setTimeout(poll, document.hidden ? 3000 : got >= 300 ? 0 : pace(failed));
  };

  const pace = (failed = false) => {
    if (connected && !failed) return LIVE_CHECK_MS;
    const busy = Date.now() - lastNew < 2500;
    return options.quick ? (busy ? 330 : 800) : busy ? 650 : 1300;
  };

  const look = () => {
    if (asking) askAgain = true;
    else poll();
  };

  const unlisten = listen(code, {
    news(news) {
      if (news.topic === 'back') look();
      if (news.topic !== 'ink' || news.sheet !== sheet || news.seq <= after) return;
      // The next strokes go straight on the pad. If any are missing in between, ask for them all.
      if (!first && news.seq === after + 1) add([news.seq, news.ms, news.ops as Op[]]);
      else look();
    },
    status(up) {
      connected = up;
      if (asking) return;
      clearTimeout(timer);
      timer = setTimeout(poll, pace());
    },
  });
  poll();

  return () => {
    stopped = true;
    clearTimeout(timer);
    unlisten();
    controller?.abort();
  };
}
