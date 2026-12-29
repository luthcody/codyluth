'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'react-toastify';
import { LogEntry, Person, RoomView, Team, otherTeam } from '../../../lib/games/types';
import styles from '../games.module.scss';
import { ApiError, api, sendJson, showError } from './api';
import { burst, dealCards, slumpCards, tellDots, waveCards } from './effects';
import Face from './face';
import { Moment, Show, celebrate, useMoments } from './show';

// Cloudflare's free plan has a daily request limit, so check less often when nothing is
// happening, and not at all while the page is hidden.
const POLL_MS = 1500;
const IDLE_POLL_MS = 5000;
const IDLE_AFTER_MS = 3 * 60 * 1000;
const TEAM_NAMES: Record<Team, string> = { blue: 'Blue team', red: 'Red team' };
const TEAMS: Team[] = ['blue', 'red'];

type Act = (action: Record<string, unknown>) => Promise<boolean>;

const tokenKey = (code: string) => `guess-who:${code}`;

export default function Room({ code, onExit, onSignedOut }: { code: string; onExit: () => void; onSignedOut: () => void }) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [problem, setProblem] = useState('');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const token = useRef<string | null>(null);
  const signedOut = useRef(onSignedOut);
  signedOut.current = onSignedOut;

  // Updates can arrive out of order, so never step back to an older one.
  const receive = useCallback((next: RoomView) => {
    setRoom((current) => (current && next.version < current.version ? current : next));
  }, []);

  useEffect(() => {
    token.current = localStorage.getItem(tokenKey(code));
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastVersion = 0;
    let lastChange = Date.now();

    const poll = async () => {
      clearTimeout(timer);
      const sentToken = token.current;
      try {
        const result = await api(`/guess-who/${encodeURIComponent(code)}`, {
          headers: sentToken ? { 'x-player': sentToken } : {},
          signal: AbortSignal.timeout(8000),
        });
        if (stopped) return;
        // Ignore a reply that was requested before this device joined or left.
        if (sentToken === token.current) receive(result.room);
        setOffline(false);
        if (result.room.version !== lastVersion) {
          lastVersion = result.room.version;
          lastChange = Date.now();
        }
      } catch (error) {
        if (stopped) return;
        const status = (error as ApiError).status;
        if (status === 401) return signedOut.current();
        if (status === 404) return setProblem((error as ApiError).message);
        setOffline(true);
      }
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(poll, Date.now() - lastChange > IDLE_AFTER_MS ? IDLE_POLL_MS : POLL_MS);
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
  }, [code, receive]);

  const board = useRef<HTMLDivElement>(null);
  const stopConfetti = useRef<(() => void) | null>(null);
  const { moment, skip } = useMoments(room, (done: Moment) => {
    if (done.kind === 'deal') dealCards(board.current);
    if (done.kind === 'turn' && done.mine) waveCards(board.current);
    if (done.kind === 'over') {
      if (!done.won) return slumpCards(board.current);
      stopConfetti.current = celebrate(done.team);
      waveCards(board.current, 26);
    }
  });

  const playing = room?.phase === 'ask' || room?.phase === 'answer';
  const mood = playing ? room.turn : room?.phase === 'over' ? room.winner : null;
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
  // The start button is far down the page on a phone, and the board is at the top.
  useEffect(() => {
    if (playing) window.scrollTo(0, 0);
  }, [playing]);

  const act: Act = async (action) => {
    setBusy(true);
    try {
      const result = await api(
        `/guess-who/${encodeURIComponent(code)}`,
        sendJson('POST', action, token.current ? { 'x-player': token.current } : {}),
      );
      if (action.type === 'join') {
        token.current = result.token;
        localStorage.setItem(tokenKey(code), result.token);
      }
      receive(result.room);
      return true;
    } catch (error) {
      showError(error);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (room?.phase !== 'lobby' && !window.confirm('Leave this game?')) return;
    if (await act({ type: 'leave' })) {
      localStorage.removeItem(tokenKey(code));
      onExit();
    }
  };

  if (problem)
    return (
      <div className={styles.narrow}>
        <p>{problem}</p>
        <button className={styles.primary} onClick={onExit}>
          Back
        </button>
      </div>
    );
  if (!room) return <p>{offline ? "Can't reach the game. Trying again..." : 'Loading...'}</p>;

  return (
    <div>
      {createPortal(<div className={`${styles.glow} ${mood ? styles[mood] : ''}`} aria-hidden="true" />, document.body)}
      <Show moment={moment} skip={skip} />
      {offline && (
        <p className={styles.error} role="alert">
          Connection lost. Trying again...
        </p>
      )}
      {!room.me ? (
        <Join room={room} act={act} busy={busy} />
      ) : room.phase === 'lobby' ? (
        <Lobby room={room} act={act} busy={busy} />
      ) : (
        <Game room={room} act={act} busy={busy} boardRef={board} showing={!!moment} />
      )}
      {room.me && (
        <button className={styles.textButton} onClick={leave} disabled={busy}>
          Leave game
        </button>
      )}
    </div>
  );
}

function TeamLists({ room }: { room: RoomView }) {
  return (
    <div className={styles.teams}>
      {TEAMS.map((team) => (
        <section key={team} className={styles[team]}>
          <h2>{TEAM_NAMES[team]}</h2>
          <ul>
            {room.players
              .filter((p) => p.team === team)
              .map((p) => (
                <li key={p.id} className={p.online ? undefined : styles.away}>
                  <span className={styles.avatar} aria-hidden="true">
                    {Array.from(p.name)[0]}
                  </span>
                  <span>
                    {p.name}
                    {p.id === room.me?.id && ' (you)'}
                    {!p.online && ' (away)'}
                  </span>
                </li>
              ))}
            {!room.players.some((p) => p.team === team) && <li className={styles.away}>Nobody yet</li>}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Join({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const [name, setName] = useState('');
  return (
    <div>
      <div className={styles.narrow}>
        <label htmlFor="player-name">Your name</label>
        <input
          id="player-name"
          className={styles.input}
          value={name}
          maxLength={20}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
        <div className={styles.joinButtons}>
          {TEAMS.map((team) => (
            <button
              key={team}
              className={`${styles.primary} ${styles[team]}`}
              disabled={busy || !name.trim()}
              onClick={() => act({ type: 'join', name, team })}
            >
              Join {TEAM_NAMES[team].toLowerCase()}
            </button>
          ))}
        </div>
      </div>
      <TeamLists room={room} />
    </div>
  );
}

function Lobby({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const ready = TEAMS.every((team) => room.players.some((p) => p.team === team));

  const invite = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: 'Family Guess Who', url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied');
      }
    } catch (error: any) {
      if (error.name !== 'AbortError') toast.info(`Share this link: ${url}`);
    }
  };

  return (
    <div>
      <div className={styles.invite}>
        <span>Game code</span>
        <strong role="img" aria-label={Array.from(room.code).join(' ')}>
          {Array.from(room.code).map((letter, i) => (
            <span key={i} aria-hidden="true">
              {letter}
            </span>
          ))}
        </strong>
        <button className={styles.secondary} onClick={invite}>
          Share link
        </button>
      </div>
      <TeamLists room={room} />
      <fieldset className={styles.rule}>
        <legend>If a team guesses the wrong person</legend>
        {(
          [
            ['turn', 'They lose their turn'],
            ['game', 'They lose the game'],
          ] as const
        ).map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name="wrong-guess"
              checked={room.wrongGuess === value}
              disabled={busy}
              onChange={() => act({ type: 'setRule', wrongGuess: value })}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className={styles.toolbar}>
        <button
          className={`${styles.primary} ${ready ? styles.ready : ''}`}
          disabled={busy || !ready}
          onClick={() => act({ type: 'start' })}
        >
          Start game
        </button>
        <button className={styles.secondary} disabled={busy} onClick={() => act({ type: 'switchTeam' })}>
          Switch team
        </button>
        {!ready && <span className={styles.hint}>Both teams need at least one player.</span>}
      </div>
    </div>
  );
}

function Game({
  room,
  act,
  busy,
  boardRef,
  showing,
}: {
  room: RoomView;
  act: Act;
  busy: boolean;
  boardRef: React.RefObject<HTMLDivElement>;
  showing: boolean;
}) {
  const me = room.me!;
  const over = room.phase === 'over';
  const canGuess = room.phase === 'ask' && room.turn === me.team;
  const [guessing, setGuessing] = useState(false);
  const [guess, setGuess] = useState<string | null>(null);
  // Cards move as soon as they're tapped, before the server has replied.
  const [tapped, setTapped] = useState<Record<string, boolean>>({});
  const isDown = (id: string) => tapped[id] ?? room.down.includes(id);

  // Drop out of guessing when the turn ends, for example if a teammate asked something.
  useEffect(() => {
    if (!canGuess) {
      setGuessing(false);
      setGuess(null);
    }
  }, [canGuess]);

  const find = (id: string | null) => room.board.find((p) => p.id === id);
  const mine = find(room.mySecret)!;
  const guessed = find(guess);

  const pick = async ({ id }: Person, card: HTMLElement) => {
    if (guessing) return setGuess(id);
    const down = !isDown(id);
    if (down) {
      const box = card.getBoundingClientRect();
      const at = { x: box.left + box.width / 2, y: box.bottom - 12 };
      burst(at.x, at.y, [`--team-${me.team}`, '--strong'], 12, 220);
      tellDots({ type: 'burst', ...at, color: `--team-${me.team}`, strength: 0.2 });
    }
    setTapped((now) => ({ ...now, [id]: down }));
    await act({ type: 'flip', personId: id, down });
    setTapped(({ [id]: latest, ...rest }) => (latest === undefined || latest === down ? rest : { ...rest, [id]: latest }));
  };

  return (
    <div className={styles.game}>
      <div className={`${styles.status} ${styles[over ? room.winner! : room.turn]}`}>
        {over ? (
          <Result key={showing ? 'waiting' : 'shown'} room={room} act={act} busy={busy} />
        ) : guessing ? (
          <div>
            <h2>{guessed ? `Is it ${guessed.name}?` : 'Tap the person you think it is'}</h2>
            <div className={styles.inline}>
              <button
                className={styles.primary}
                disabled={busy || !guessed}
                onClick={async () => {
                  await act({ type: 'guess', personId: guess });
                  setGuessing(false);
                  setGuess(null);
                }}
              >
                Final answer
              </button>
              <button
                className={styles.secondary}
                onClick={() => {
                  setGuessing(false);
                  setGuess(null);
                }}
              >
                Go back
              </button>
            </div>
          </div>
        ) : (
          <Turn room={room} act={act} busy={busy} onGuess={() => setGuessing(true)} />
        )}
      </div>

      <div className={styles.table}>
        <div ref={boardRef} className={`${styles.board} ${styles[me.team]} ${guessing ? styles.guessing : ''}`}>
          {room.board.map((person) => {
            const down = isDown(person.id);
            return (
              <button
                key={person.id}
                className={`${styles.card} ${down ? styles.down : ''} ${guess === person.id ? styles.selected : ''}`}
                onClick={(event) => pick(person, event.currentTarget)}
                disabled={over}
                aria-pressed={guessing ? guess === person.id : down}
                aria-label={guessing ? `Guess ${person.name}` : `${person.name}, ${down ? 'flipped down' : 'still up'}`}
              >
                <span className={styles.flipper}>
                  <span className={styles.back}>
                    <span className={styles.name}>{person.name}</span>
                  </span>
                  <span className={styles.front}>
                    <Face person={person} />
                    <span className={styles.name}>{person.name}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <aside className={styles.side}>
          {!over && (
            <div className={`${styles.secret} ${styles[me.team]}`}>
              <Face person={mine} />
              <p>
                Your team&apos;s person is <strong>{mine.name}</strong>
              </p>
            </div>
          )}
          <div className={styles.scores}>
            <Score label="You have" team={me.team} left={room.board.length - room.down.length} total={room.board.length} />
            <Score
              label={`${TEAM_NAMES[otherTeam(me.team)]} has`}
              team={otherTeam(me.team)}
              left={room.opponentUp}
              total={room.board.length}
            />
          </div>
          <Log log={room.log} />
        </aside>
      </div>
      <TeamLists room={room} />
      <p className={styles.hint}>Game code {room.code}. Latecomers can still join.</p>
    </div>
  );
}

/** How many faces a team has left, as a tiny board whose cards fall over. */
function Score({ label, team, left, total }: { label: string; team: Team; left: number; total: number }) {
  return (
    <div className={`${styles.score} ${styles[team]}`}>
      <span>
        {label} <strong key={left}>{left}</strong> left
      </span>
      <span className={styles.pips} aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i < left ? undefined : styles.pipDown} />
        ))}
      </span>
    </div>
  );
}

const Dots = () => (
  <span className={styles.dots} aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);

function Turn({ room, act, busy, onGuess }: { room: RoomView; act: Act; busy: boolean; onGuess: () => void }) {
  const [text, setText] = useState('');
  const me = room.me!;
  const myTurn = room.turn === me.team;
  const them = TEAM_NAMES[otherTeam(me.team)];
  const last = room.log[room.log.length - 1];
  const question = last?.kind === 'question' ? last : null;
  const quoted = question?.text ? `"${question.text}"` : 'They asked out loud.';

  if (room.phase === 'answer') {
    if (myTurn)
      return (
        <div>
          <h2 key="waiting">
            Waiting for {them.toLowerCase()} to answer <Dots />
          </h2>
          <p className={styles.bubble}>{question?.text ? quoted : 'You asked out loud.'}</p>
        </div>
      );
    return (
      <div>
        <h2 key={`question-${room.log.length}`} className={styles.bubble}>
          {question?.text ? quoted : `${them} asked out loud`}
        </h2>
        <div className={styles.answers}>
          <button
            className={`${styles.primary} ${styles.answerYes}`}
            disabled={busy}
            onClick={() => act({ type: 'answer', yes: true })}
          >
            Yes
          </button>
          <button
            className={`${styles.primary} ${styles.answerNo}`}
            disabled={busy}
            onClick={() => act({ type: 'answer', yes: false })}
          >
            No
          </button>
        </div>
      </div>
    );
  }

  const previous = last && <Previous entry={last} />;
  if (!myTurn)
    return (
      <div>
        <h2 key="theirs">
          {them}&apos;s turn <Dots />
        </h2>
        {previous || <p>They&apos;re thinking of a question.</p>}
      </div>
    );

  return (
    <div>
      <h2 key="ours">Your team&apos;s turn</h2>
      {previous}
      {question && question.answer && (
        <button
          className={styles.textButton}
          disabled={busy}
          onClick={() => act({ type: 'fixAnswer', yes: question.answer === 'no' })}
        >
          Oops, change our answer to {question.answer === 'no' ? 'yes' : 'no'}
        </button>
      )}
      <form
        className={styles.inline}
        onSubmit={async (event) => {
          event.preventDefault();
          if (await act({ type: 'ask', text })) setText('');
        }}
      >
        <input
          className={`${styles.input} ${styles.question}`}
          aria-label="Your question"
          placeholder="Do they wear glasses?"
          value={text}
          maxLength={140}
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
        />
        <button className={styles.primary} disabled={busy}>
          {text.trim() ? 'Ask' : 'We asked out loud'}
        </button>
        <button type="button" className={styles.secondary} disabled={busy} onClick={onGuess}>
          Make a guess
        </button>
      </form>
    </div>
  );
}

function Previous({ entry }: { entry: LogEntry }) {
  return (
    <p>
      <LogText entry={entry} />
    </p>
  );
}

function LogText({ entry }: { entry: LogEntry }) {
  if (entry.kind === 'guess')
    return (
      <>
        {entry.by} guessed {entry.personName}: <strong>{entry.correct ? 'right!' : 'wrong'}</strong>
      </>
    );
  return (
    <>
      {entry.by}: {entry.text || 'asked out loud'}{' '}
      <strong>{entry.answer ? (entry.answer === 'yes' ? 'Yes' : 'No') : '...'}</strong>
    </>
  );
}

function Log({ log }: { log: LogEntry[] }) {
  if (!log.length) return <p className={styles.hint}>Tap a face to flip it down. Your whole team shares this board.</p>;
  return (
    <ol className={styles.log} aria-label="Questions so far, newest first">
      {log
        .map((entry, i) => (
          <li key={i} className={styles[entry.team]}>
            <LogText entry={entry} />
          </li>
        ))
        .reverse()}
    </ol>
  );
}

function Result({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const me = room.me!;
  const reveal: [string, string | null][] = [
    ['Your person', room.mySecret],
    ['Their person', room.theirSecret],
  ];
  return (
    <div>
      <h2 className={styles.winner}>{room.winner === me.team ? 'Your team wins!' : `${TEAM_NAMES[room.winner!]} wins`}</h2>
      <div className={styles.reveal}>
        {reveal.map(([label, id]) => {
          const person = room.board.find((p) => p.id === id);
          return (
            person && (
              <figure key={label}>
                <Face person={person} />
                <figcaption>
                  {label}
                  <strong>{person.name}</strong>
                </figcaption>
              </figure>
            )
          );
        })}
      </div>
      <div className={styles.inline}>
        <button className={styles.primary} disabled={busy} onClick={() => act({ type: 'start' })}>
          Play again
        </button>
        <button className={styles.secondary} disabled={busy} onClick={() => act({ type: 'toLobby' })}>
          Change teams
        </button>
      </div>
    </div>
  );
}
