// Carries a drawing between screens. The artist's phone sends what it drew a few times a
// second; every other screen asks for what it hasn't seen yet. Plain requests, so it works
// on anything, with the pace tuned to stay well inside the hosting's daily allowance.

import { Ink, Op } from './ink';

const URL = '/api/games/sketch/strokes';
const SEND_EVERY_MS = 260;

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

export type Sender = {
  push(op: Op): void;
  stop(): void;
};

/**
 * Sends the artist's strokes in order, one request at a time. A batch that fails is sent
 * again with the same number, so nothing is lost or doubled on a shaky connection.
 */
export function createSender(code: string, pen: string, firstSeq: number, onRefused: () => void): Sender {
  let waiting: Op[] = [];
  let seq = firstSeq;
  let stopped = false;
  let sending = false;
  let since = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = async () => {
    timer = undefined;
    if (sending || stopped || !waiting.length) return;
    sending = true;
    const ops = waiting.splice(0, 12);
    const now = performance.now();
    const body = JSON.stringify({ code, pen, seq, ms: Math.min(1500, Math.round(now - since)), ops });
    since = now;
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
    sending = false;
    if (waiting.length) timer = setTimeout(flush, 60);
  };

  return {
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
 * Keeps a pad up to date with a drawing someone else is making. `quick` is for the TV,
 * which everyone is watching; phones ask a little less often. Returns a function that stops it.
 */
export function watchDrawing(sheet: string, ink: Ink, options: { quick: boolean; live: () => boolean }) {
  const controller = typeof AbortController === 'undefined' ? null : new AbortController();
  let stopped = false;
  let after = 0;
  let first = true;
  let lastNew = 0;
  let timer: ReturnType<typeof setTimeout>;

  const poll = async () => {
    let got = 0;
    try {
      const batches = await fetchBatches(sheet, after, controller?.signal);
      if (stopped) return;
      got = batches.length;
      for (const [seq, ms, ops] of batches) {
        after = seq;
        // What was drawn before this screen arrived is simply shown; after that it's played live.
        if (first) ops.forEach((op) => ink.draw(op));
        else ink.feed(ms, ops);
      }
      first = false;
      if (got) lastNew = Date.now();
    } catch {
      if (stopped) return;
    }
    // The turn is over and nothing more is coming.
    if (!options.live() && !got && !first) return;
    const busy = Date.now() - lastNew < 2500;
    const wait = got >= 300 ? 0 : options.quick ? (busy ? 330 : 800) : busy ? 650 : 1300;
    timer = setTimeout(poll, document.hidden ? 3000 : wait);
  };
  poll();

  return () => {
    stopped = true;
    clearTimeout(timer);
    controller?.abort();
  };
}
