// Keeps a screen up to date with a game: it looks when live news says something changed, when
// the game's own clock is about to change something, and now and then besides.

import { listen } from './live';

const MINUTE = 60 * 1000;
// With live news coming in. A look is also how a game knows its players are still here, and it
// counts them as away after 45 seconds, so this can't be much longer.
const LIVE_MS = 12 * 1000;
const LIVE_SPREAD_MS = 2 * 1000;
// Without it: quick while things are happening, slower once a game goes quiet.
const quietDelay = (quietFor: number) => (quietFor > 5 * MINUTE ? 6000 : quietFor > MINUTE ? 3000 : 1500);
const SOONEST_MS = 400;
// Screens don't all ask at the very moment time runs out: the first one moves the game on, and the rest hear about it.
const LATE_MS = 50;
const LATE_SPREAD_MS = 350;

/** What a look can find out: the game's version, and in how long it will next change by itself. */
export type Found = { version: number; nextIn?: number | null };

export type KeepUp = {
  /** Looks right away. */
  now(): void;
  /** Call this with every copy of the game that arrives, also the ones that come back from a move. */
  saw(found: Found): void;
  stop(): void;
};

/**
 * `look` fetches the game and passes it to `saw`. It returns false if it couldn't reach the
 * game, and 'stop' if there's no use in trying again.
 */
export function keepUp(code: string, look: () => Promise<boolean | 'stop'>): KeepUp {
  let stopped = false;
  let live = false;
  let reached = true;
  let asking = false;
  let askAgain = false;
  let version = 0;
  let told = 0; // the newest version there has been news of
  let nextAt: number | null = null;
  let lastChange = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const plan = () => {
    clearTimeout(timer);
    if (stopped || asking || document.hidden) return;
    let wait = live && reached ? LIVE_MS + Math.random() * LIVE_SPREAD_MS : quietDelay(Date.now() - lastChange);
    if (nextAt !== null) wait = Math.min(wait, Math.max(SOONEST_MS, nextAt - Date.now() + LATE_MS + Math.random() * LATE_SPREAD_MS));
    timer = setTimeout(ask, wait);
  };

  const ask = async () => {
    clearTimeout(timer);
    asking = true;
    askAgain = false;
    nextAt = null;
    const result = await look().catch(() => false as const);
    if (stopped) return;
    if (result === 'stop') return stop();
    asking = false;
    reached = result;
    // One at a time, however fast the news comes in.
    const behind = reached && told > version;
    told = 0;
    if ((askAgain || behind) && !document.hidden) ask();
    else plan();
  };

  const now = () => {
    lastChange = Date.now();
    if (stopped || document.hidden) return; // it looks as soon as it's back in view
    if (asking) askAgain = true;
    else ask();
  };

  const saw = (found: Found) => {
    if (found.version < version) return;
    if (found.version > version) lastChange = Date.now();
    version = found.version;
    nextAt = found.nextIn == null ? null : Date.now() + found.nextIn;
    plan();
  };

  const onVisible = () => {
    if (document.hidden) clearTimeout(timer);
    else now();
  };

  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    unlisten();
  };

  document.addEventListener('visibilitychange', onVisible);
  const unlisten = listen(code, {
    news(news) {
      if (news.topic === 'back') return now();
      if (news.topic !== 'room' || news.version <= version) return;
      told = Math.max(told, news.version);
      if (!asking) now();
    },
    status(connected) {
      live = connected;
      plan();
    },
  });
  ask();
  return { now, saw, stop };
}
