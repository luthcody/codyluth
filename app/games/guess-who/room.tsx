'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'react-toastify';
import { LogEntry, Person, PlayerInfo, RoomView, Suggestion, Team, otherTeam } from '../../../lib/games/types';
import styles from '../games.module.scss';
import { ApiError, api, sendJson, showError } from './api';
import { burst, dealCards, slumpCards, tellDots, waveCards } from './effects';
import Face from './face';
import { Dots, LogText, TEAMS, TEAM_NAMES, captainName } from './parts';
import { Moment, Show, celebrate, useMoments } from './show';

// Cloudflare's free plan has a daily request limit, so check less often when nothing is
// happening, and not at all while the page is hidden.
import { ConfirmButton, MasterPanel, Paused } from '../kit/master';
import { JoinQr } from '../kit/qr';
import { PlayerFace } from '../kit/faces';
import { Who, WhoFace, joinBody, useWho, whoKey, whoName } from '../kit/who';
import kit from '../kit/kit.module.scss';
import { Minis } from '../mini/minis';

const POLL_MS = 1500;
const IDLE_POLL_MS = 5000;
const IDLE_AFTER_MS = 3 * 60 * 1000;

type Act = (action: Record<string, unknown>) => Promise<boolean>;

const tokenKey = (code: string) => `guess-who:${code}`;

export default function Room({ code, onExit, onSignedOut }: { code: string; onExit: () => void; onSignedOut: () => void }) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [problem, setProblem] = useState('');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const checkNow = useRef<() => void>(() => undefined);
  const refresh = useCallback(() => checkNow.current(), []);
  const token = useRef<string | null>(null);
  const signedOut = useRef(onSignedOut);
  useEffect(() => {
    signedOut.current = onSignedOut;
  });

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

    let asking = false;
    let askAgain = false;
    checkNow.current = () => {
      lastChange = Date.now();
      if (asking) askAgain = true;
      else poll();
    };

    const poll = async () => {
      clearTimeout(timer);
      asking = true;
      askAgain = false;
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
      asking = false;
      clearTimeout(timer);
      if (askAgain) return poll();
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

  const playing = room?.phase === 'ask' || room?.phase === 'answer' || room?.phase === 'flip';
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

  const everyone = room && room.mine.length > 1 ? ` That's everyone on this device: ${listNames(room.mine)}.` : '';
  const leave = async () => {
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
  if (room.ended)
    return (
      <div className={styles.narrow}>
        <p>The game master has ended this game.</p>
        <button className={styles.primary} onClick={onExit}>
          Back
        </button>
      </div>
    );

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
        <div className={kit.pausable}>
          <Game room={room} act={act} busy={busy} boardRef={board} showing={!!moment} />
          {room.paused && <Paused isMaster={room.isMaster} masterName={room.masterName} />}
        </div>
      )}
      <MasterPanel
        isMaster={room.isMaster}
        masterName={room.masterName}
        masterAway={room.masterAway}
        joined={!!room.me}
        paused={room.paused}
        canPause={playing}
        players={room.players}
        extra={room.phase === 'ask' || room.phase === 'flip' ? [{ type: 'skipCaptain', label: 'Pass the captain on' }] : []}
        busy={busy}
        onAction={(type, playerId) => act({ type, playerId })}
      />
      {room.me && (
        <ConfirmButton className={styles.textButton} disabled={busy} question={`Leave this game?${everyone}`} yes="Leave" sure={room.phase !== 'lobby' || !!everyone} onConfirm={leave}>
          Leave game
        </ConfirmButton>
      )}
      <Minis
        code={room.code}
        name="Guess Who"
        phase={playing ? 'playing' : room.phase}
        players={room.players}
        mine={room.mine.map((p) => p.id)}
        summary={room.minis}
        token={() => token.current}
        refresh={refresh}
      />
    </div>
  );
}

const listNames = (players: { name: string }[]) => players.map((p) => p.name).join(', ');

function TeamLists({ room }: { room: RoomView }) {
  const playing = room.phase !== 'lobby' && room.phase !== 'over';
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
                  <PlayerFace player={p} className={p.online ? undefined : styles.awayFace} />
                  <span>
                    {p.name}
                    {room.mine.some((mine) => mine.id === p.id) && (room.mine.length > 1 ? ' (this device)' : ' (you)')}
                    {!p.online && ' (away)'}
                    {playing && room.captains[team] === p.id && (
                      <em className={styles.captain}>{room.turn === team ? 'Captain' : 'Captain next'}</em>
                    )}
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

/** Adds people without their own phone or tablet to this one. */
function Sharing({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const [name, setName] = useState('');
  const shared = room.mine.length > 1;

  return (
    <section className={styles.sharing}>
      <h2>Sharing this device?</h2>
      <p>
        {shared
          ? 'Everyone here gets their own turn as captain.'
          : `Add anyone without their own phone. They'll play on the ${TEAM_NAMES[room.me!.team].toLowerCase()} with you.`}
      </p>
      {shared && (
        <ul>
          {room.mine.map((player) => (
            <li key={player.id}>
              {player.name}
              <ConfirmButton
                label={`Remove ${player.name}`}
                disabled={busy}
                question={`Take ${player.name} out of the game?`}
                yes="Take out"
                sure={room.phase !== 'lobby'}
                onConfirm={() => act({ type: 'leave', as: player.id })}
              >
                &times;
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      <AddWaiting room={room} act={act} busy={busy} />
      <form
        className={styles.inline}
        onSubmit={async (event) => {
          event.preventDefault();
          if (await act({ type: 'addPlayer', name })) setName('');
        }}
      >
        <input
          className={styles.input}
          aria-label="Name of another player on this device"
          placeholder="A guest's name"
          value={name}
          maxLength={20}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
        <button className={styles.secondary} disabled={busy || !name.trim()}>
          Add player
        </button>
      </form>
    </section>
  );
}

/** The people of this phone who aren't in the game yet. */
function useWaiting(room: RoomView) {
  const [who] = useWho();
  return (who || []).filter((one) =>
    'person' in one ? !room.players.some((p) => p.person?.id === one.person.id) : !room.mine.some((p) => !p.person && p.name === one.guest),
  );
}

function Join({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const waiting = useWaiting(room);
  // Everyone on a phone plays on the same team: the first joins, and the rest are added beside them.
  const join = async (team: Team) => {
    const [first, ...rest] = waiting;
    if (!first || !(await act({ type: 'join', team, ...joinBody(first) }))) return;
    for (const one of rest) if (!(await act({ type: 'addPlayer', ...joinBody(one) }))) return;
  };
  return (
    <div>
      <div className={styles.narrow}>
        <p>{waiting.length > 1 ? 'Pick a team for everyone on this phone' : 'Pick your team'}</p>
        <div className={kit.joinAs}>
          {waiting.map((one) => (
            <span key={whoKey(one)} className={kit.whoChip}>
              <WhoFace who={one} />
              {whoName(one)}
            </span>
          ))}
        </div>
        <div className={styles.joinButtons}>
          {TEAMS.map((team) => (
            <button key={team} className={`${styles.primary} ${styles[team]}`} disabled={busy || !waiting.length} onClick={() => join(team)}>
              Join {TEAM_NAMES[team].toLowerCase()}
            </button>
          ))}
        </div>
        {!waiting.length && <p className={styles.hint}>Everyone on this phone is already in this game on another device.</p>}
      </div>
      <TeamLists room={room} />
    </div>
  );
}

/** People of this phone who can be added to the game with one tap. */
function AddWaiting({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const waiting: Who[] = useWaiting(room);
  if (!waiting.length) return null;
  return (
    <div className={kit.joinAs}>
      {waiting.map((one) => (
        <button key={whoKey(one)} className={styles.secondary} disabled={busy} onClick={() => act({ type: 'addPlayer', ...joinBody(one) })}>
          <WhoFace who={one} />
          Add {whoName(one)}
        </button>
      ))}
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
        <span className={kit.scan}>
          <JoinQr code={room.code} className={kit.qr} />
          <span>Scan to join. No password to type.</span>
        </span>
      </div>
      <TeamLists room={room} />
      <Sharing room={room} act={act} busy={busy} />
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
      <p className={styles.hint}>
        Each turn, one player is their team&apos;s captain. They ask the question and flip the faces, while teammates
        suggest which ones. The captain changes every turn, and everyone has to agree before a team guesses.
      </p>
      <p className={styles.hint}>
        Got a TV? Open <strong>{window.location.host.replace(/^www\./, '')}/tv</strong> on it to show the game to the room.
      </p>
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
  boardRef: React.RefObject<HTMLDivElement | null>;
  showing: boolean;
}) {
  // People sharing a device say who is tapping. It starts from the captain again every turn.
  const [picked, setPicked] = useState<string | null>(null);
  const me = room.mine.find((p) => p.id === picked) || room.me!;
  useEffect(() => setPicked(null), [room.turn, room.phase]);
  const over = room.phase === 'over';
  const myTurn = room.turn === me.team;
  const captain = room.captains[me.team] === me.id;
  const flipping = room.phase === 'flip' && myTurn;
  const canGuess = room.phase === 'ask' && myTurn && captain && !room.proposal;
  const pickTapper = flipping && room.mine.length > 1;
  const [guessing, setGuessing] = useState(false);
  const [guess, setGuess] = useState<string | null>(null);
  // Cards move as soon as they're tapped, before the server has replied.
  const [tapped, setTapped] = useState<Record<string, boolean>>({});
  const isDown = (id: string) => tapped[id] ?? room.down.includes(id);
  const [suggested, setSuggested] = useState<Record<string, Idea>>({});
  const suggestionsFor = (id: string) => {
    const saved = room.suggestions.filter((s) => s.personId === id);
    if (!(id in suggested)) return saved;
    const others = saved.filter((s) => s.by !== me.id);
    const down = suggested[id];
    return down === null ? others : [...others, { by: me.id, personId: id, down }];
  };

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
  const teammates = room.players.filter((p) => p.team === me.team && p.id !== me.id);

  const pick = async ({ id }: Person, card: HTMLElement) => {
    if (guessing) return setGuess(id);
    if (!flipping) {
      const when = myTurn ? 'once your question is answered' : "on your team's turn";
      return void toast.info(`You can flip faces ${when}.`, { toastId: 'not-yet' });
    }
    if (!captain) return suggest(id);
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

  // Each tap moves on to the next idea: flip it, keep it, no opinion.
  const suggest = async (id: string) => {
    const now = suggestionsFor(id).find((s) => s.by === me.id)?.down ?? null;
    const down = now === null ? !isDown(id) : now ? false : null;
    setSuggested((all) => ({ ...all, [id]: down }));
    await act({ type: 'suggest', as: me.id, personId: id, down });
    setSuggested(({ [id]: latest, ...rest }) => (latest === undefined || latest === down ? rest : { ...rest, [id]: latest }));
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
                {teammates.some((p) => p.online) ? 'Ask my team' : 'Final answer'}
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
          <Turn
            room={room}
            me={me}
            act={act}
            busy={busy}
            saving={Object.keys(tapped).length > 0}
            onGuess={() => setGuessing(true)}
          />
        )}
        {pickTapper && (
          <div className={styles.tappers} role="group" aria-label="Who is tapping">
            <span>Tapping:</span>
            {room.mine.map((player) => (
              <button key={player.id} aria-pressed={player.id === me.id} onClick={() => setPicked(player.id)}>
                {player.name}
                {player.id === room.captains[me.team] && ' (captain)'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={styles.table}>
        <div ref={boardRef} className={`${styles.board} ${styles[me.team]} ${guessing ? styles.guessing : ''}`}>
          {room.board.map((person) => {
            const down = isDown(person.id);
            const ideas = flipping ? suggestionsFor(person.id) : [];
            const proposed = room.proposal?.personId === person.id;
            return (
              <button
                key={person.id}
                className={`${styles.card} ${down ? styles.down : ''} ${
                  guess === person.id || proposed ? styles.selected : ''
                } ${over || guessing || flipping ? '' : styles.waiting}`}
                onClick={(event) => pick(person, event.currentTarget)}
                disabled={over}
                aria-pressed={guessing ? guess === person.id : down}
                aria-label={
                  guessing
                    ? `Guess ${person.name}`
                    : `${person.name}, ${down ? 'flipped down' : 'still up'}${describe(room, ideas)}`
                }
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
                <Ideas room={room} ideas={ideas} />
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
      <Sharing room={room} act={act} busy={busy} />
      <p className={styles.hint}>Game code {room.code}. Latecomers can still join.</p>
    </div>
  );
}

/** Whether to flip a face, or null for no opinion. */
type Idea = boolean | null;

const nameOf = (room: RoomView, id: string) => room.players.find((p) => p.id === id)?.name || '?';

const describe = (room: RoomView, ideas: Suggestion[]) =>
  ideas.map((idea) => `. ${nameOf(room, idea.by)} says ${idea.down ? 'flip' : 'keep'}`).join('');

/** What teammates think about one face, with their initials. */
function Ideas({ room, ideas }: { room: RoomView; ideas: Suggestion[] }) {
  return (
    <span className={styles.ideas} aria-hidden="true">
      {[true, false].map((down) => {
        const by = ideas.filter((idea) => idea.down === down).map((idea) => idea.by);
        return (
          by.length > 0 && (
            <span
              key={String(down)}
              className={`${down ? styles.flipIdea : styles.keepIdea} ${by.some((id) => room.mine.some((p) => p.id === id)) ? styles.myIdea : ''}`}
            >
              {down ? 'Flip' : 'Keep'} <b key={by.length}>{by.length > 2 ? by.length : by.map((id) => Array.from(nameOf(room, id))[0]).join(' ')}</b>
            </span>
          )
        );
      })}
    </span>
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

function Turn({
  room,
  me,
  act,
  busy,
  saving,
  onGuess,
}: {
  room: RoomView;
  me: PlayerInfo;
  act: Act;
  busy: boolean;
  saving: boolean;
  onGuess: () => void;
}) {
  const [text, setText] = useState('');
  const shared = room.mine.length > 1;
  const myTurn = room.turn === me.team;
  const them = TEAM_NAMES[otherTeam(me.team)];
  const captain = room.players.find((p) => p.id === room.captains[room.turn]);
  const leading = captain?.id === me.id;
  const next = room.mine.find((p) => p.id === room.captains[me.team]);
  const alone = !room.players.some((p) => p.team === me.team && p.id !== me.id);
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
  const takeOver = myTurn && !leading && !captain?.online && (
    <div className={styles.inline}>
      <span>{captain?.name} is away.</span>
      {room.mine.map((player) => (
        <button
          key={player.id}
          className={styles.secondary}
          disabled={busy}
          onClick={() => act({ type: 'takeOver', as: player.id })}
        >
          {shared ? `Make ${player.name} captain` : 'Take over as captain'}
        </button>
      ))}
    </div>
  );

  if (room.phase === 'flip') {
    if (!myTurn)
      return (
        <div>
          <h2 key="they-flip">
            {them} is flipping faces <Dots />
          </h2>
          {previous}
          {question?.answer && (
            <button
              className={styles.textButton}
              disabled={busy}
              onClick={() => act({ type: 'fixAnswer', yes: question.answer === 'no' })}
            >
              Oops, change our answer to {question.answer === 'no' ? 'yes' : 'no'}
            </button>
          )}
        </div>
      );
    if (!leading)
      return (
        <div>
          <h2 key="suggest">Help {captain?.name} decide</h2>
          {previous}
          <p>Tap a face once to say flip, twice to say keep.</p>
          {takeOver}
        </div>
      );
    return (
      <div>
        <h2 key="flip">{shared ? `${me.name}, flip` : 'Flip'} everyone it can&apos;t be</h2>
        {previous}
        {!alone && <p>Your team&apos;s suggestions show on the faces. You decide.</p>}
        {/* Locking in before the last tap is saved would lose it. */}
        <button className={styles.primary} disabled={busy || saving} onClick={() => act({ type: 'lockIn' })}>
          Lock in
        </button>
      </div>
    );
  }
  if (!myTurn)
    return (
      <div>
        <h2 key="theirs">
          {room.agreeing ? `${them} is agreeing on a guess` : `${captain?.name || them} is asking for ${them.toLowerCase()}`}{' '}
          <Dots />
        </h2>
        {previous || <p>They&apos;re thinking of a question.</p>}
        {next && !alone && <p>{shared ? `${next.name} is` : "You're"} the captain next.</p>}
      </div>
    );

  if (room.proposal) return <Agree room={room} act={act} busy={busy} takeOver={takeOver} />;

  const refused = room.refused && (
    <p>
      <strong>{room.refused.by}</strong> doesn&apos;t think it&apos;s {room.refused.personName}.
    </p>
  );
  if (!leading)
    return (
      <div>
        <h2 key="teammate-asks">
          {captain?.name} is asking for your team <Dots />
        </h2>
        {refused || previous || <p>Help them think of a good question.</p>}
        {takeOver}
      </div>
    );

  return (
    <div>
      <h2 key="ours">{alone ? 'Your turn to ask' : `${shared ? `${me.name}, you're` : "You're"} the captain. Ask a question`}</h2>
      {refused || previous}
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

/** The captain has named somebody. It only becomes the team's guess once every teammate who is around agrees. */
function Agree({ room, act, busy, takeOver }: { room: RoomView; act: Act; busy: boolean; takeOver: React.ReactNode }) {
  const me = room.me!;
  const { personId, agreed } = room.proposal!;
  const person = room.board.find((p) => p.id === personId)!;
  const captainId = room.captains[me.team];
  const leading = captainId === me.id;
  const undecided = room.players.filter((p) => p.team === me.team && p.id !== captainId && !agreed.includes(p.id));
  const waitingFor = undecided.filter((p) => p.online).map((p) => p.name);
  // People sharing a device answer one at a time.
  const voter = room.mine.find((p) => undecided.some((other) => other.id === p.id));
  const shared = room.mine.length > 1;
  const answer = (player: PlayerInfo, yes: boolean) => act({ type: 'agree', as: player.id, personId, yes });
  const wait = waitingFor.length ? (
    <>
      Waiting for {waitingFor.join(', ')} <Dots />
    </>
  ) : (
    'Everyone here agrees.'
  );

  return (
    <div className={styles.agree}>
      <Face person={person} />
      <div>
        <h2 key={personId}>{leading ? `Is it ${person.name}?` : `${captainName(room, me.team)} thinks it's ${person.name}`}</h2>
        {voter && (
          <>
            <p>
              {shared ? (
                <>
                  <strong>{voter.name}</strong>, do you agree?
                </>
              ) : (
                'Everyone has to agree before you guess.'
              )}
            </p>
            <div className={`${styles.inline} ${styles.vote}`}>
              <button className={styles.primary} disabled={busy} onClick={() => answer(voter, true)}>
                Agree
              </button>
              <button className={styles.secondary} disabled={busy} onClick={() => answer(voter, false)}>
                Not them
              </button>
            </div>
          </>
        )}
        {leading ? (
          <>
            {!voter && <p>{wait}</p>}
            <div className={styles.inline}>
              {!waitingFor.length && (
                <button className={styles.primary} disabled={busy} onClick={() => act({ type: 'guess', personId })}>
                  Final answer
                </button>
              )}
              <button className={styles.secondary} disabled={busy} onClick={() => act({ type: 'cancelGuess' })}>
                Take it back
              </button>
            </div>
          </>
        ) : (
          <>
            {!voter && (
              <>
                <p>You agreed. {wait}</p>
                <button className={styles.textButton} disabled={busy} onClick={() => answer(me, false)}>
                  Change that to no
                </button>
              </>
            )}
            {takeOver}
          </>
        )}
      </div>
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

function Log({ log }: { log: LogEntry[] }) {
  if (!log.length) return <p className={styles.hint}>Your whole team shares this board. Faces get flipped after each answer.</p>;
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
