'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { renderSVG } from 'uqr';
import { RoomView, Team, otherTeam } from '../../lib/games/types';
import games from '../games/games.module.scss';
import { dealCards, tellDots, waveCards } from '../games/guess-who/effects';
import Face from '../games/guess-who/face';
import FamilyCode from '../games/guess-who/family-code';
import { Hero, Title } from '../games/guess-who/hero';
import { Dots, LogText, TEAMS, TEAM_NAMES, captainName } from '../games/guess-who/parts';
import { Moment, Show, celebrate, useMoments } from '../games/guess-who/show';
import styles from './tv.module.scss';
import { useCurrentGame } from './use-current-game';

const GAME_PATH = '/games/guess-who';
const siteName = () => window.location.host.replace(/^www\./, '');

/** A screen for the whole room. It only watches: everything is played from the phones. */
export default function Tv() {
  const { status, room, offline, unlock } = useCurrentGame();
  useWakeLock(!!room);

  useEffect(() => {
    document.documentElement.dataset.tv = 'on';
    return () => {
      delete document.documentElement.dataset.tv;
    };
  }, []);

  if (status === 'loading' && !room) return offline ? <p>Can&apos;t reach the game. Trying again...</p> : null;

  // In the body, so the page's own width and fade-in don't apply.
  return createPortal(
    <div className={`${games.page} ${styles.screen}`}>
      {status === 'locked' ? (
        <div className={styles.locked}>
          <Title text="Family Guess Who" />
          <FamilyCode onDone={unlock} />
        </div>
      ) : room ? (
        <Watch key={room.code} room={room} />
      ) : (
        <Waiting />
      )}
      <div className={styles.corner}>
        {offline && <span role="alert">Connection lost. Trying again...</span>}
        <FullScreen />
      </div>
    </div>,
    document.body,
  );
}

/** Stops a laptop or tablet from dimming during a game. Not every browser can. */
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

function FullScreen() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const check = () => setAvailable(!!document.fullscreenEnabled && !document.fullscreenElement);
    check();
    document.addEventListener('fullscreenchange', check);
    return () => document.removeEventListener('fullscreenchange', check);
  }, []);
  if (!available) return null;
  return (
    <button className={styles.fullScreen} onClick={() => document.documentElement.requestFullscreen().catch(() => undefined)}>
      Full screen
    </button>
  );
}

function QrCode({ path }: { path: string }) {
  const svg = renderSVG(window.location.origin + path, { border: 3, ecc: 'M' });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- drawn here, nothing to download
    <img className={styles.qr} alt="Code to scan with a phone" src={`data:image/svg+xml,${encodeURIComponent(svg)}`} />
  );
}

function Waiting() {
  return (
    <div className={styles.waiting}>
      <Title text="Family Guess Who" />
      <Hero />
      <div className={styles.scan}>
        <QrCode path={GAME_PATH} />
        <div>
          <h2>Scan to start a game</h2>
          <p>
            Or open <strong>{siteName()}/games</strong> on a phone. The game shows up here by itself.
          </p>
        </div>
      </div>
    </div>
  );
}

function Watch({ room }: { room: RoomView }) {
  const board = useRef<HTMLDivElement>(null);
  const stopConfetti = useRef<(() => void) | null>(null);
  const { moment, skip } = useMoments(
    room,
    (done: Moment) => {
      if (done.kind === 'deal') dealCards(board.current);
      if (done.kind === 'turn') waveCards(board.current);
      if (done.kind === 'over') stopConfetti.current = celebrate(done.team);
    },
    true,
  );

  const over = room.phase === 'over';
  const mood = room.phase === 'lobby' ? null : over ? room.winner : room.turn;
  useEffect(() => {
    tellDots({ type: 'tint', color: mood && `--team-${mood}` });
  }, [mood]);
  useEffect(
    () => () => {
      stopConfetti.current?.();
      tellDots({ type: 'tint', color: null });
    },
    [],
  );

  return (
    <>
      <div className={`${games.glow} ${mood ? games[mood] : ''}`} aria-hidden="true" />
      <Show moment={moment} skip={skip} big />
      {room.phase === 'lobby' ? (
        <Lobby room={room} />
      ) : over ? (
        <Result key={moment ? 'waiting' : 'shown'} room={room} />
      ) : (
        <Table room={room} boardRef={board} />
      )}
    </>
  );
}

function Lobby({ room }: { room: RoomView }) {
  const missing = TEAMS.filter((team) => !room.players.some((p) => p.team === team));
  return (
    <div className={styles.lobby}>
      <section className={styles.join}>
        <h1>Join the game</h1>
        <strong className={styles.code} role="img" aria-label={Array.from(room.code).join(' ')}>
          {Array.from(room.code).map((letter, i) => (
            <span key={i} aria-hidden="true">
              {letter}
            </span>
          ))}
        </strong>
        <div className={styles.scan}>
          <QrCode path={`${GAME_PATH}?room=${room.code}`} />
          <p>
            Scan with your phone, or open <strong>{siteName()}/games</strong> and type the code.
          </p>
        </div>
      </section>
      <section>
        {TEAMS.map((team) => (
          <div key={team} className={`${styles.team} ${games[team]}`}>
            <h2>{TEAM_NAMES[team]}</h2>
            <Players room={room} team={team} />
          </div>
        ))}
        <p className={styles.next}>
          {missing.length === 2
            ? 'Waiting for players'
            : missing.length
              ? `Waiting for someone on the ${TEAM_NAMES[missing[0]].toLowerCase()}`
              : "Everyone in? Tap Start game on anyone's phone"}
        </p>
      </section>
    </div>
  );
}

const MOST_SHOWN = 6; // on each team, so a big family still fits

function Players({ room, team }: { room: RoomView; team: Team }) {
  // During a game the captain goes first, so a big team can't push them off the list.
  const captain = room.phase === 'lobby' ? null : room.captains[team];
  const players = room.players.filter((p) => p.team === team);
  players.sort((a, b) => Number(b.id === captain) - Number(a.id === captain));
  const extra = players.length - MOST_SHOWN;
  return (
    <ul className={styles.players}>
      {players.slice(0, MOST_SHOWN).map((p) => (
        <li
          key={p.id}
          className={`${p.online ? '' : styles.away} ${p.id === captain && room.turn === team ? styles.captain : ''}`}
        >
          {p.name}
        </li>
      ))}
      {extra > 0 && <li className={styles.away}>and {extra} more</li>}
      {!players.length && <li className={styles.away}>Nobody yet</li>}
    </ul>
  );
}

function Table({ room, boardRef }: { room: RoomView; boardRef: React.RefObject<HTMLDivElement | null> }) {
  const { columns, size } = fit(room.board.length);
  const last = room.log[room.log.length - 1];
  // The newest line is already in the headline.
  const earlier = room.log.slice(0, -1).slice(-2).reverse();
  return (
    <div className={`${styles.table} ${games[room.turn]}`}>
      <Side room={room} team="blue" />
      <main>
        <header key={`${room.log.length}-${room.phase}-${room.agreeing}`} className={styles.headline}>
          {room.phase === 'answer' && last?.kind === 'question' ? (
            <>
              <h1 className={games[otherTeam(room.turn)]}>
                {TEAM_NAMES[otherTeam(room.turn)]}, yes or no? <Dots />
              </h1>
              <p className={`${styles.question} ${last.text.length > 80 ? styles.long : ''}`}>
                {last.text ? `${last.by}: "${last.text}"` : `${last.by} asked out loud`}
              </p>
            </>
          ) : room.phase === 'flip' ? (
            <>
              <h1>
                {TEAM_NAMES[room.turn]} is flipping <Dots />
              </h1>
              <p>{last && <LogText entry={last} />}</p>
            </>
          ) : room.agreeing ? (
            <>
              <h1>
                {TEAM_NAMES[room.turn]} has a guess <Dots />
              </h1>
              <p>The whole team has to agree on it first.</p>
            </>
          ) : (
            <>
              <h1>
                {TEAM_NAMES[room.turn]}&apos;s turn <Dots />
              </h1>
              <p>
                <strong>{captainName(room, room.turn)}</strong> is the captain. {last && <LogText entry={last} />}
              </p>
            </>
          )}
        </header>
        <div
          ref={boardRef}
          className={styles.board}
          style={{ '--columns': columns, '--size': size } as React.CSSProperties}
        >
          {room.board.map((person) => (
            <div key={person.id} className={styles.card}>
              <Face person={person} />
              <span className={styles.name}>{person.name}</span>
            </div>
          ))}
        </div>
        <ol className={styles.log} aria-label="Earlier questions, newest first">
          {earlier.map((entry, i) => (
            <li key={room.log.length - i} className={games[entry.team]}>
              <LogText entry={entry} />
            </li>
          ))}
        </ol>
      </main>
      <Side room={room} team="red" />
      <p className={styles.late}>
        Join late at <strong>{siteName()}/games</strong> with code <strong>{room.code}</strong>
      </p>
    </div>
  );
}

// The space for the board, in the screen's own units (see tv.module.scss).
const BOARD = { width: 60, height: 29, gap: 0.8, name: 2 };

/** The arrangement that makes the faces as large as possible. */
function fit(count: number) {
  let best = { columns: 1, size: 0 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const wide = (BOARD.width - BOARD.gap * (columns - 1)) / columns;
    const tall = (BOARD.height - BOARD.gap * (rows - 1)) / rows - BOARD.name;
    const size = Math.min(wide, tall, 14);
    if (size > best.size) best = { columns, size };
  }
  return best;
}

/** One team's players, and how many faces they have left. */
function Side({ room, team }: { room: RoomView; team: Team }) {
  const left = room.left[team];
  return (
    <aside className={`${styles.side} ${games[team]} ${room.turn === team ? styles.active : ''}`}>
      <h2>{TEAM_NAMES[team]}</h2>
      <p className={styles.left}>
        <strong key={left}>{left}</strong> left
      </p>
      <div className={styles.pips} aria-hidden="true">
        {room.board.map((person, i) => (
          <i key={person.id} className={i < left ? undefined : styles.pipDown} />
        ))}
      </div>
      <Players room={room} team={team} />
    </aside>
  );
}

function Result({ room }: { room: RoomView }) {
  const winner = room.winner!;
  return (
    <div className={`${styles.result} ${games[winner]}`}>
      <h1>{TEAM_NAMES[winner]} wins!</h1>
      <div className={styles.reveal}>
        {TEAMS.map((team) => {
          const person = room.board.find((p) => p.id === room.reveal?.[team]);
          return (
            person && (
              <figure key={team} className={games[team]}>
                <figcaption>{TEAM_NAMES[team]}&apos;s person</figcaption>
                <Face person={person} />
                <strong>{person.name}</strong>
              </figure>
            )
          );
        })}
      </div>
      <p>Tap Play again on anyone&apos;s phone for a rematch.</p>
    </div>
  );
}
