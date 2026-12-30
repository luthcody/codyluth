'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { GameView, KitPlayer } from '../../../lib/games/kit/types';
import games from '../games.module.scss';
import { entryOf } from '../registry';
import { tellDots } from '../guess-who/effects';
import { FamilyGate } from './gate';
import styles from './kit.module.scss';
import { ConfirmButton, MasterPanel, Paused } from './master';
import { JoinQr } from './qr';
import { GameEntry } from './types';
import { Leaderboard, PlayerFace } from './faces';
import { Minis } from '../mini/minis';
import { Who, WhoFace, WhoGate, WhoPicker, joinBody, useWho, whoKey, whoName } from './who';
import { Game, deviceToken, saveDeviceToken, useGame } from './use-game';

/** The whole phone side of a game: getting in, the lobby, the game master, and the game's own screen in the middle. */
export function GameShell({ code }: { code: string }) {
  const game = useGame(code);
  const router = useRouter();
  const { room, problem, offline } = game;
  const exit = () => router.push('/games');

  let content: React.ReactNode;
  if (problem)
    content = (
      <div className={games.narrow}>
        <p>{problem}</p>
        <button className={games.primary} onClick={exit}>
          Back to the games
        </button>
      </div>
    );
  else if (!room) content = <p>{offline ? "Can't reach the game. Trying again..." : 'Loading...'}</p>;
  else content = <Room game={game} room={room} onExit={exit} />;

  return (
    <div className={games.page}>
      <FamilyGate signedOut={game.signedOut} onSignedIn={game.retry}>
        <WhoGate>{content}</WhoGate>
      </FamilyGate>
    </div>
  );
}

function Room({ game, room, onExit }: { game: Game; room: GameView; onExit: () => void }) {
  const entry = entryOf(room.kind);
  const { post, busy } = game;
  const mine = room.players.filter((p) => room.mine.includes(p.id));
  const [holder, setHolder] = useState<string | null>(null);
  const me = mine.find((p) => p.id === holder) || mine[0];
  const playing = room.phase === 'playing' || room.phase === 'over';

  // The lobby is long on a phone, and the game starts at the top.
  useEffect(() => {
    if (playing) window.scrollTo(0, 0);
  }, [playing]);

  // The dots behind the page spell the game's name as it opens.
  const title = entry?.name;
  useEffect(() => {
    if (title) tellDots({ type: 'text', lines: title.toUpperCase().split(' ') });
  }, [title]);

  if (!entry) return <p>This game needs a newer version of the site. Reload the page.</p>;

  if (room.phase === 'ended')
    return (
      <div className={games.narrow}>
        <h1 className={games.title}>{entry.name}</h1>
        <p>The game master has ended this game.</p>
        <button className={games.primary} onClick={onExit}>
          Back to the games
        </button>
      </div>
    );

  const everyone = mine.length > 1 ? ` That's everyone on this device: ${mine.map((p) => p.name).join(', ')}.` : '';
  const leave = async () => {
    if (await post({ type: 'leave' })) {
      if (!room.isMaster) saveDeviceToken(room.code, null);
      onExit();
    }
  };

  const master = (
    <MasterPanel
      isMaster={room.isMaster}
      masterName={room.masterName}
      masterAway={room.masterAway}
      joined={mine.length > 0}
      paused={room.paused}
      canPause={room.phase === 'playing'}
      players={room.players}
      extra={room.phase === 'playing' ? entry.masterActions : []}
      busy={busy}
      onAction={(type, playerId) => {
        if (entry.masterActions?.some((action) => action.type === type)) post({ type: 'master', action: { type } });
        else post({ type, playerId });
      }}
    />
  );

  return (
    <div className={styles.room} style={entry.accent ? ({ '--game': entry.accent } as React.CSSProperties) : undefined}>
      {game.offline && (
        <p className={games.error} role="alert">
          Connection lost. Trying again...
        </p>
      )}
      {!playing || !me ? (
        <Lobby room={room} entry={entry} game={game} mine={mine} />
      ) : (
        <>
          <header className={styles.bar}>
            <strong>{entry.name}</strong>
            <span>{room.code}</span>
          </header>
          {mine.length > 1 && (
            <div className={styles.holder} role="group" aria-label="Who is holding the phone">
              <span>Playing as</span>
              {mine.map((p) => (
                <button key={p.id} className={p.id === me.id ? styles.holding : undefined} aria-pressed={p.id === me.id} onClick={() => setHolder(p.id)}>
                  {p.name}
                </button>
              ))}
            </div>
          )}
          <div className={styles.stage}>
            <entry.Phone view={room.game} room={room} me={me} mine={mine} isMaster={room.isMaster} send={(action, as) => game.send(action, as || me.id)} master={(action) => post({ type: 'master', action })} busy={busy} hold={setHolder} />
            {room.paused && <Paused isMaster={room.isMaster} masterName={room.masterName} />}
          </div>
          {room.phase === 'over' && room.isMaster && (
            <div className={styles.again}>
              <button className={`${games.primary} ${games.ready}`} disabled={busy} onClick={() => post({ type: 'start' })}>
                Play again
              </button>
              <button className={games.secondary} disabled={busy} onClick={() => post({ type: 'toLobby' })}>
                Back to the lobby
              </button>
            </div>
          )}
          {room.phase === 'over' && !room.isMaster && <p className={games.hint}>{room.masterName || 'The game master'} can start another round.</p>}
        </>
      )}
      {master}
      {mine.length > 0 && (
        <ConfirmButton className={games.textButton} disabled={busy} question={`Leave this game?${everyone}`} yes="Leave" sure={room.phase !== 'lobby' || !!everyone} onConfirm={leave}>
          Leave game
        </ConfirmButton>
      )}
      <Minis code={room.code} name={entry.name} accent={entry.accent} phase={room.phase} players={room.players} mine={room.mine} summary={room.minis} token={() => deviceToken(room.code)} refresh={game.refresh} />
    </div>
  );
}

function Lobby({ room, entry, game, mine }: { room: GameView; entry: GameEntry; game: Game; mine: KitPlayer[] }) {
  const { post, busy } = game;
  const [who, setWho] = useWho();
  const [adding, setAdding] = useState(false);
  const joined = mine.length > 0;
  const missing = room.minPlayers - room.players.length;
  const midGame = room.phase !== 'lobby';

  // The people of this phone who aren't in the game yet.
  const isIn = (one: Who) =>
    'person' in one ? room.players.some((p) => p.person?.id === one.person.id) : mine.some((p) => !p.person && p.name === one.guest);
  const waiting = (who || []).filter((one) => !isIn(one));

  const join = async (people: Who[]) => {
    for (const one of people) if (!(await post({ type: 'join', ...joinBody(one) }))) return;
  };

  if (adding && who)
    return (
      <WhoPicker
        who={who}
        onDone={(next) => {
          setWho(next);
          setAdding(false);
        }}
      />
    );

  return (
    <div className={styles.lobby}>
      <div className={styles.lobbyHead}>
        {entry.Art && (
          <span className={styles.art} aria-hidden="true">
            <entry.Art />
          </span>
        )}
        <h1>{entry.name}</h1>
      </div>

      <div className={styles.invite}>
        <div>
          <span className={styles.label}>Game code</span>
          <strong className={styles.code} aria-label={Array.from(room.code).join(' ')}>
            {Array.from(room.code).map((letter, i) => (
              <span key={i} aria-hidden="true">
                {letter}
              </span>
            ))}
          </strong>
        </div>
        <div className={styles.scan}>
          <JoinQr code={room.code} className={styles.qr} />
          <span>Scan to join. No password to type.</span>
        </div>
      </div>

      <div className={styles.join}>
        {waiting.length > 0 && (
          <>
            <p>{midGame && !joined ? 'The game has started. Jump in:' : joined ? 'Also on this phone:' : 'Ready?'}</p>
            <div className={styles.joinAs}>
              {waiting.map((one) => (
                <button key={whoKey(one)} className={waiting.length > 1 ? games.secondary : `${games.primary} ${games.ready}`} disabled={busy} onClick={() => join([one])}>
                  <WhoFace who={one} />
                  Join as {whoName(one)}
                </button>
              ))}
              {waiting.length > 1 && (
                <button className={`${games.primary} ${games.ready}`} disabled={busy} onClick={() => join(waiting)}>
                  All {waiting.length} of us join
                </button>
              )}
            </div>
          </>
        )}
        <button className={games.textButton} onClick={() => setAdding(true)}>
          {joined ? 'Someone without a phone? Add them to this one' : 'Not you? Change who is on this phone'}
        </button>
      </div>

      <section className={styles.players} aria-label="Players">
        <h2>
          {room.players.length ? `${room.players.length} playing` : 'Nobody yet'}
          {!midGame && missing > 0 && <small> needs {missing} more</small>}
        </h2>
        <ul>
          {room.players.map((p, i) => {
            const here = room.mine.includes(p.id);
            return (
              <li key={p.id} className={p.online || here ? undefined : styles.away} style={{ '--i': i } as React.CSSProperties}>
                <PlayerFace player={p} />
                <span>
                  {p.name}
                  {here && (mine.length > 1 ? ' (this device)' : ' (you)')}
                </span>
                {here && mine.length > 1 && (
                  <button aria-label={`Remove ${p.name}`} disabled={busy} onClick={() => post({ type: 'leave', as: p.id })}>
                    &times;
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {entry.Settings && !midGame && (
        <section className={styles.settings}>
          <entry.Settings settings={room.settings} set={room.isMaster ? (settings) => post({ type: 'settings', settings }) : null} />
        </section>
      )}

      {!midGame &&
        (room.isMaster ? (
          <button className={`${games.primary} ${missing > 0 ? '' : games.ready} ${styles.start}`} disabled={busy || missing > 0} onClick={() => post({ type: 'start' })}>
            {missing > 0 ? `Waiting for ${missing} more` : 'Start the game'}
          </button>
        ) : (
          joined && <p className={styles.waiting}>{room.masterName || 'The game master'} starts the game when everyone is in.</p>
        ))}
      <Leaderboard kind={room.kind} />
      <p className={games.hint}>
        On a TV? Open <Link href="/tv">{typeof window === 'undefined' ? '' : window.location.host.replace(/^www\./, '')}/tv</Link> there to show every game that&apos;s running.
      </p>
    </div>
  );
}
