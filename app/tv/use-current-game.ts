import { useEffect, useState } from 'react';
import { RoomView } from '../../lib/games/types';
import { ApiError, api } from '../games/guess-who/api';

// A TV can be left on for days, so it asks less and less often while nothing happens.
const MINUTE = 60 * 1000;
const pollDelay = (quietFor: number) => (quietFor > 30 * MINUTE ? 15000 : quietFor > 3 * MINUTE ? 5000 : 1500);
const LOOK_EVERY_MS = 6000; // how often to check whether a newer game has started
const TIMEOUT_MS = 8000;

/** Many TVs have older browsers, without AbortSignal.timeout. */
async function get(path: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await api(path, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Follows whichever game the family is playing, and moves on to the next one by itself.
 * It never sends a player's token, so the server never sends it anyone's secret person.
 */
export function useCurrentGame() {
  const [status, setStatus] = useState<'loading' | 'locked' | 'ready'>('loading');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [offline, setOffline] = useState(false);
  const locked = status === 'locked';

  useEffect(() => {
    if (locked) return;
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout>;
    let code: string | null = null;
    let shown: RoomView | null = null;
    let lastLook = 0;
    let lastChange = Date.now();

    const show = (next: RoomView | null) => {
      if (next?.code !== shown?.code || next?.version !== shown?.version) lastChange = Date.now();
      shown = next;
      setRoom(next);
    };

    const update = async () => {
      // Stay with a game that is being played, even if someone opens another one.
      const busy = shown && (shown.phase === 'ask' || shown.phase === 'answer') && Date.now() - lastChange < 3 * MINUTE;
      if (!code || (!busy && Date.now() - lastLook >= LOOK_EVERY_MS)) {
        code = (await get('/guess-who')).code;
        lastLook = Date.now();
      }
      const next = code ? (await get(`/guess-who/${code}`)).room : null;
      if (!stopped) show(next);
    };

    const poll = async () => {
      if (running) return;
      running = true;
      clearTimeout(timer);
      try {
        await update();
        if (stopped) return;
        setStatus('ready');
        setOffline(false);
      } catch (error) {
        if (stopped) return;
        const { status: problem } = error as ApiError;
        if (problem === 401) {
          setRoom(null);
          return setStatus('locked');
        }
        if (problem === 404) code = null; // the game has expired, so look for another
        else setOffline(true);
      } finally {
        running = false;
      }
      const delay = pollDelay(Date.now() - lastChange);
      if (!document.hidden) timer = setTimeout(poll, shown ? delay : Math.max(delay, 4000));
    };

    const onVisible = () => {
      if (!document.hidden) poll();
    };
    poll();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [locked]);

  return { status, room, offline, unlock: () => setStatus('loading') };
}
