'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { RunningGame } from '../../lib/games/kit/types';
import { ALL_GAMES } from '../../lib/games/live';
import games from '../games/games.module.scss';
import { ApiError, LOCKED_EVENT, api } from '../games/guess-who/api';
import { Hero, Title } from '../games/guess-who/hero';
import type { Group } from '../games/kit/group';
import { listen } from '../games/kit/live';
import { JoinQr } from '../games/kit/qr';
import { TvSize } from '../games/kit/types';
import { get } from '../games/kit/use-game';
import { cardOf, entryOf } from '../games/registry';
import GuessWhoPane from './guess-who-pane';
import KitPane from './kit-pane';
import Locked from './locked';
import Screensaver from './screensaver/screensaver';
import { PaneContext } from './pane';
import styles from './tv.module.scss';

const siteName = () => window.location.host.replace(/^www\./, '');
const LOOK_EVERY_MS = 4000;
const QUIET_LOOK_MS = 15000; // a TV can be left on for days with nothing to show, or have live news
const AWAKE_WHILE_WAITING_MS = 6 * 60 * 60 * 1000;

/** Keeps the list of games in play. They stay in the order they started, so each keeps its place on the screen. */
function useRunning() {
  const [status, setStatus] = useState<'loading' | 'locked' | 'ready'>('loading');
  const [running, setRunning] = useState<RunningGame[]>([]);
  const [offline, setOffline] = useState(false);
  const locked = status === 'locked';

  useEffect(() => {
    if (locked) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let any = false;
    let emptySince = Date.now();
    let connected = false;
    let reached = true;
    let asked = 0;

    const look = async () => {
      clearTimeout(timer);
      const mine = ++asked;
      try {
        const { games: next }: { games: RunningGame[] } = await get('/play');
        if (stopped || mine !== asked) return; // a later look knows better
        reached = true;
        any = next.length > 0;
        if (any) emptySince = Date.now();
        // A game nobody has had open for a minute gives up its window until someone is back.
        const shown = next.filter((game) => !game.away);
        // Only a real change redraws the screen.
        setRunning((now) => (JSON.stringify(now) === JSON.stringify(shown) ? now : shown));
        setStatus('ready');
        setOffline(false);
      } catch (error) {
        if (stopped || mine !== asked) return;
        reached = false;
        if ((error as ApiError).status === 401) {
          setRunning([]);
          return setStatus('locked');
        }
        setOffline(true);
      }
      plan();
    };

    const plan = () => {
      clearTimeout(timer);
      const quiet = !any && Date.now() - emptySince > 10 * 60 * 1000;
      if (!document.hidden) timer = setTimeout(look, quiet || (connected && reached) ? QUIET_LOOK_MS : LOOK_EVERY_MS);
    };

    const onVisible = () => {
      if (!document.hidden) look();
    };
    look();
    // A game that starts or ends shows at once.
    const unlisten = listen(ALL_GAMES, {
      news: onVisible,
      status(up) {
        connected = up;
        plan();
      },
    });
    document.addEventListener('visibilitychange', onVisible);
    // The games were just turned off.
    const onLocked = () => {
      setRunning([]);
      setStatus('locked');
    };
    window.addEventListener(LOCKED_EVENT, onLocked);
    return () => {
      stopped = true;
      clearTimeout(timer);
      unlisten();
      window.removeEventListener(LOCKED_EVENT, onLocked);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [locked]);

  return { status, running, offline, unlock: () => setStatus('loading') };
}

/**
 * A screen for the whole room. It only watches: everything is played from the phones.
 * One game fills it, two sit side by side, and three or four each take a quarter.
 */
export default function Tv() {
  const { status, running, offline, unlock } = useRunning();
  const playing = running.length > 0;
  const group = useGroupName(status === 'ready');
  const [changing, setChanging] = useState(false);
  const woken = useWoken();
  // The screen stays awake through an evening of waiting between games, but not for ever.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (playing || status !== 'ready') return;
    const timer = setTimeout(() => setWaited(true), AWAKE_WHILE_WAITING_MS);
    return () => {
      clearTimeout(timer);
      setWaited(false);
    };
  }, [playing, status]);
  useWakeLock(playing || (status === 'ready' && !waited));

  useEffect(() => {
    document.documentElement.dataset.tv = 'on';
    return () => {
      delete document.documentElement.dataset.tv;
    };
  }, []);

  if (status === 'loading') return offline ? <p>Can&apos;t reach the games. Trying again...</p> : null;

  const size: TvSize = running.length <= 1 ? 'full' : running.length === 2 ? 'half' : 'quarter';

  // In the body, so the page's own width and fade-in don't apply.
  return createPortal(
    <div className={`${games.page} ${styles.screen}`}>
      {status === 'locked' ? (
        <Locked onDone={unlock} />
      ) : changing ? (
        // Everything on the screen belongs to the old group, so start again.
        <Locked onDone={() => window.location.reload()} onCancel={() => setChanging(false)} />
      ) : running.length ? (
        <>
          {running.map((game, i) => (
            <Pane key={game.code} game={game} size={size} place={i} solo={running.length === 1} />
          ))}
          {running.length === 3 && <Spare />}
        </>
      ) : (
        <Screensaver site={siteName()}>
          <Waiting group={group} />
        </Screensaver>
      )}
      <div className={styles.corner}>
        {offline && <span role="alert">Connection lost. Trying again...</span>}
        {status === 'ready' && group && !changing && (!playing || woken) && (
          <button className={styles.fullScreen} onClick={() => setChanging(true)}>
            {group}: change group
          </button>
        )}
        <FullScreen show={!playing || woken} />
      </div>
    </div>,
    document.body,
  );
}

/** The name of the group this TV shows. */
function useGroupName(ready: boolean) {
  const [name, setName] = useState('');
  useEffect(() => {
    if (!ready) return;
    let stopped = false;
    api<{ group: Group | null }>('/session').then(
      ({ group }) => stopped || setName(group?.name || ''),
      () => undefined,
    );
    return () => {
      stopped = true;
    };
  }, [ready]);
  return name;
}

/**
 * One game's part of the screen. Every pane is laid out as a whole screen and then shrunk
 * to fit its place, so a game looks the same at any size and its effects can't spill out.
 */
function Pane({ game, size, place, solo }: { game: RunningGame; size: TvSize; place: number; solo: boolean }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const context = useMemo(() => ({ element, solo }), [element, solo]);
  const card = cardOf(game.kind);
  const entry = entryOf(game.kind);

  return (
    <div
      ref={setElement}
      className={`${styles.pane} ${styles[size]}`}
      data-place={place}
      style={card?.accent ? ({ '--game': card.accent } as React.CSSProperties) : undefined}
    >
      <PaneContext.Provider value={context}>
        <header className={styles.frame}>
          <strong>{card?.name || 'A game'}</strong>
          {game.paused && <em>Paused</em>}
          <span className={styles.late}>
            <span>
              Join in: scan, or type <b>{game.code}</b> at {siteName()}/games
            </span>
            <JoinQr code={game.code} className={styles.frameQr} />
          </span>
        </header>
        <div className={styles.body}>
          {game.kind === 'guess-who' ? (
            <GuessWhoPane code={game.code} size={size} />
          ) : entry ? (
            <KitPane code={game.code} size={size} entry={entry} />
          ) : (
            <p>Reload this page to see this game.</p>
          )}
          {game.paused && (
            <div className={styles.paused} role="status">
              <span aria-hidden="true">
                <i />
                <i />
              </span>
              <strong>Paused</strong>
            </div>
          )}
        </div>
      </PaneContext.Provider>
    </div>
  );
}

/** The empty quarter when three games are running. */
function Spare() {
  return (
    <div className={`${styles.pane} ${styles.quarter}`} data-place={3}>
      <div className={styles.spare}>
        <JoinQr code={null} className={styles.qr} />
        <div>
          <h2>Room for one more</h2>
          <p>Scan to start another game.</p>
        </div>
      </div>
    </div>
  );
}

/** Stops a laptop or tablet from dimming. Not every browser can. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let lock: { release: () => Promise<void> } | null = null;
    let stopped = false;
    // The browser drops the lock whenever the page is hidden.
    const request = async () => {
      if (document.hidden) return;
      try {
        const got = await (navigator as any).wakeLock?.request('screen');
        if (stopped) got?.release();
        else lock = got || null;
      } catch {
        // Low battery, for example. The game still works.
      }
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', request);
      lock?.release().catch(() => undefined);
    };
  }, [on]);
}

const SHOW_BUTTON_MS = 5000;

/** True for a few seconds after the mouse, a key or the screen is touched, so that buttons don't sit on top of a game. */
function useWoken() {
  const [woken, setWoken] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setWoken(true);
      clearTimeout(timer);
      timer = setTimeout(() => setWoken(false), SHOW_BUTTON_MS);
    };
    const events = ['pointermove', 'pointerdown', 'keydown'];
    events.forEach((event) => window.addEventListener(event, wake));
    return () => {
      clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, wake));
    };
  }, []);
  return woken;
}

function FullScreen({ show }: { show: boolean }) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const check = () => setAvailable(!!document.fullscreenEnabled && !document.fullscreenElement);
    check();
    document.addEventListener('fullscreenchange', check);
    return () => document.removeEventListener('fullscreenchange', check);
  }, []);
  if (!available || !show) return null;
  return (
    <button className={styles.fullScreen} onClick={() => document.documentElement.requestFullscreen().catch(() => undefined)}>
      Full screen
    </button>
  );
}

function Waiting({ group }: { group: string }) {
  return (
    <div className={styles.waiting}>
      <Title key={group} text={`${group} games`.trim()} />
      <Hero />
      <div className={styles.scan}>
        <JoinQr code={null} className={styles.qr} />
        <div>
          <h2>Scan to start a game</h2>
          <p>
            You&apos;ll be signed in, with nothing to type. Or open <strong>{siteName()}/games</strong> on a phone. Games
            show up here by themselves, up to four at once.
          </p>
        </div>
      </div>
    </div>
  );
}
