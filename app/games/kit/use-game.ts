import { useCallback, useEffect, useRef, useState } from 'react';
import { GameView } from '../../../lib/games/kit/types';
import { ApiError, api, sendJson, showError } from '../guess-who/api';

const MINUTE = 60 * 1000;
// Quick while things are happening, slower once a room goes quiet, to stay inside the site's daily allowance.
const pollDelay = (quietFor: number) => (quietFor > 5 * MINUTE ? 6000 : quietFor > MINUTE ? 3000 : 1500);
const TIMEOUT_MS = 8000;

const tokenKey = (code: string) => `game:${code.toUpperCase()}`;

/** The private token this device was given when it made or joined a game. Send it as the `x-player` header. */
export const deviceToken = (code: string) => {
  try {
    return localStorage.getItem(tokenKey(code));
  } catch {
    return null;
  }
};
export const saveDeviceToken = (code: string, token: string | null) => {
  try {
    if (token) localStorage.setItem(tokenKey(code), token);
    else localStorage.removeItem(tokenKey(code));
  } catch {
    // Private browsing. The game works until the page is closed.
  }
};

/** Where a game is played. Guess Who is older than the kit and has its own page. */
export const roomPath = (kind: string, code: string) =>
  `${kind === 'guess-who' ? '/games/guess-who' : '/games/play'}?room=${encodeURIComponent(code.toUpperCase())}`;

/** Starts a game of this kind and returns where to go. This device becomes its game master. */
export async function createGame(kind: string) {
  const { code, token } = await api('/play', sendJson('POST', { kind }));
  if (kind === 'guess-who') localStorage.setItem(`guess-who:${code}`, token);
  else saveDeviceToken(code, token);
  return roomPath(kind, code);
}

/** Many TVs have older browsers, without AbortSignal.timeout. */
export async function get(path: string, headers: Record<string, string> = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await api(path, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export type Game<View = any, Settings = any> = {
  /** Null until the first answer arrives. */
  room: GameView<View, Settings> | null;
  /** Set when the game can't be shown at all, such as a wrong code. */
  problem: string;
  offline: boolean;
  signedOut: boolean;
  busy: boolean;
  /** Sends one of the kit's own requests (join, start, pause...). Shows errors itself. */
  post(body: Record<string, unknown>): Promise<boolean>;
  /** Sends a move to the game's `act` rule, as one of the players on this device. */
  send(action: Record<string, unknown>, as?: string): Promise<boolean>;
  /** Asks for the latest right away, and checks often again for a while. */
  refresh(): void;
  /** Starts again after the device has signed in. */
  retry(): void;
};

/**
 * Keeps a game up to date and sends moves to it. `watch` is for a TV: it never sends
 * a token, so the server never gives it anything secret.
 */
export function useGame<View = any, Settings = any>(code: string, watch = false): Game<View, Settings> {
  const [room, setRoom] = useState<GameView<View, Settings> | null>(null);
  const [problem, setProblem] = useState('');
  const [offline, setOffline] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const token = useRef<string | null>(null);
  const checkNow = useRef<() => void>(() => undefined);
  const path = `/play/${encodeURIComponent(code)}`;

  // Updates can arrive out of order, so never step back to an older one.
  const receive = useCallback((next: GameView<View, Settings>) => {
    setRoom((current) => (current && next.version < current.version ? current : next));
  }, []);

  useEffect(() => {
    token.current = watch ? null : deviceToken(code);
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastVersion = 0;
    let lastChange = Date.now();

    let asking = false;
    let askAgain = false;
    checkNow.current = () => {
      lastChange = Date.now();
      // One at a time, however fast the news comes in.
      if (asking) askAgain = true;
      else poll();
    };

    const poll = async () => {
      clearTimeout(timer);
      asking = true;
      askAgain = false;
      const sentToken = token.current;
      try {
        const result = await get(path, sentToken ? { 'x-player': sentToken } : {});
        if (stopped) return;
        // Ignore a reply that was asked for before this device joined or left.
        if (sentToken === token.current) receive(result.room);
        setOffline(false);
        if (result.room.version !== lastVersion) {
          lastVersion = result.room.version;
          lastChange = Date.now();
        }
      } catch (error) {
        if (stopped) return;
        const status = (error as ApiError).status;
        if (status === 401) return setSignedOut(true);
        if (status === 404) return setProblem((error as ApiError).message);
        setOffline(true);
      }
      asking = false;
      clearTimeout(timer);
      if (askAgain) return poll();
      if (!document.hidden) timer = setTimeout(poll, pollDelay(Date.now() - lastChange));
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
  }, [code, path, watch, receive, attempt]);

  const post = useCallback(
    async (body: Record<string, unknown>) => {
      setBusy(true);
      try {
        const result = await api(path, sendJson('POST', body, token.current ? { 'x-player': token.current } : {}));
        if (result.token && result.token !== token.current) {
          token.current = result.token;
          saveDeviceToken(code, result.token);
        }
        receive(result.room);
        return true;
      } catch (error) {
        showError(error);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [code, path, receive],
  );

  const send = useCallback((action: Record<string, unknown>, as?: string) => post({ type: 'act', as, action }), [post]);

  const retry = useCallback(() => {
    setSignedOut(false);
    setAttempt((now) => now + 1);
  }, []);

  const refresh = useCallback(() => checkNow.current(), []);

  return { room, problem, offline, signedOut, busy, post, send, refresh, retry };
}
