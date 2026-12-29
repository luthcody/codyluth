import React, { useContext, useEffect, useRef, useState } from 'react';
import { RoomView, Team, otherTeam } from '../../lib/games/types';
import games from '../games/games.module.scss';
import { ApiError } from '../games/guess-who/api';
import { dealCards, tellDots, waveCards } from '../games/guess-who/effects';
import Face from '../games/guess-who/face';
import { Dots, LogText, TEAMS, TEAM_NAMES, captainName } from '../games/guess-who/parts';
import { Moment, Show, celebrate, useMoments } from '../games/guess-who/show';
import { TvSize } from '../games/kit/types';
import { JoinQr } from '../games/kit/qr';
import { get } from '../games/kit/use-game';
import { PaneContext } from './pane';
import styles from './tv.module.scss';

const POLL_MS = 1500;

/**
 * Guess Who in one pane of the TV. It never sends a player's token, so the server
 * never sends it anyone's secret person until the game is over.
 */
export default function GuessWhoPane({ code, size }: { code: string; size: TvSize }) {
  const [room, setRoom] = useState<RoomView | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = (await get(`/guess-who/${code}`)).room;
        if (!stopped) setRoom(next);
      } catch (error) {
        // The TV's own list notices a finished game. Anything else is a blip: try again.
        if ((error as ApiError).status === 404) return;
      }
      if (!stopped && !document.hidden) timer = setTimeout(poll, POLL_MS);
    };
    const onVisible = () => {
      clearTimeout(timer);
      if (!document.hidden) poll();
    };
    poll();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [code]);

  return room ? <Watch room={room} size={size} /> : null;
}

function Watch({ room, size }: { room: RoomView; size: TvSize }) {
  const { element, solo } = useContext(PaneContext);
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
  // The floating dots belong to the whole screen, so they only take a game's colour when it has the TV to itself.
  useEffect(() => {
    if (solo) tellDots({ type: 'tint', color: mood && `--team-${mood}` });
  }, [mood, solo]);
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
      <Show moment={moment} skip={skip} big into={element} />
      {room.phase === 'lobby' ? (
        <Lobby room={room} />
      ) : over ? (
        <Result key={moment ? 'waiting' : 'shown'} room={room} />
      ) : (
        <Table room={room} boardRef={board} size={size} />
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
          <JoinQr code={room.code} className={styles.qr} />
          <p>Scan with your phone and you&apos;re in. Nothing to type.</p>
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
          {room.masterName && <small> {room.masterName} is the game master.</small>}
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

function Table({ room, boardRef, size: pane }: { room: RoomView; boardRef: React.RefObject<HTMLDivElement | null>; size: TvSize }) {
  const { columns, size } = fit(room.board.length, pane === 'half' ? TALL_BOARD : BOARD);
  const last = room.log[room.log.length - 1];
  // The newest line is already in the headline.
  const earlier = room.log.slice(0, -1).slice(-1);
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
    </div>
  );
}

// The space for the board, in the screen's own units (see tv.module.scss).
const BOARD = { width: 60, height: 27, gap: 0.8, name: 2 };
// With two games side by side each pane is tall, and the teams sit above the board.
const TALL_BOARD = { width: 92, height: 54, gap: 0.8, name: 2 };

/** The arrangement that makes the faces as large as possible. */
function fit(count: number, BOARD: { width: number; height: number; gap: number; name: number }) {
  let best = { columns: 1, size: 0 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const wide = (BOARD.width - BOARD.gap * (columns - 1)) / columns;
    const tall = (BOARD.height - BOARD.gap * (rows - 1)) / rows - BOARD.name;
    const size = Math.min(wide, tall, 16);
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
