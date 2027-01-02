'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MAX_RUNNING_GAMES, RunningGame } from '../../lib/games/kit/types';
import { ALL_GAMES } from '../../lib/games/live';
import styles from './games.module.scss';
import { api, showError } from './guess-who/api';
import { Leaderboard } from './kit/faces';
import { FamilyGate } from './kit/gate';
import { useGroup } from './kit/group';
import { InviteLink } from './kit/invite';
import { useLive } from './kit/live';
import { WhoBar, WhoGate } from './kit/who';
import draw from './draw/draw.module.scss';
import kit from './kit/kit.module.scss';
import { createGame, roomPath } from './kit/use-game';
import { Lounge } from './mini/lounge';
import { cardOf, cards } from './registry';

const accent = (color?: string) => (color ? ({ '--game': color } as React.CSSProperties) : undefined);

/** A group's games. Until a device has scanned a QR code from the TV, it only sees what the games are. */
export default function Games() {
  return (
    <div className={styles.page}>
      <FamilyGate heading={(group) => <h1 className={styles.title}>{group ? `${group.name} games` : 'Games'}</h1>}>
        <WhoGate>
          <WhoBar />
          <List />
        </WhoGate>
      </FamilyGate>
    </div>
  );
}

function List() {
  const group = useGroup()!;
  const router = useRouter();
  const [running, setRunning] = useState<RunningGame[]>([]);
  const [kinds, setKinds] = useState<string[] | null>(null);
  const [starting, setStarting] = useState('');
  const [code, setCode] = useState('');
  const [board, setBoard] = useState('guess-who');

  // A game that starts or ends shows at once.
  const loadNow = useRef<() => void>(() => undefined);
  useLive(ALL_GAMES, () => loadNow.current());
  useEffect(() => {
    let stopped = false;
    const load = () =>
      document.hidden ||
      api('/play').then(
        (result) => {
          if (stopped) return;
          setRunning(result.games);
          setKinds(result.kinds);
        },
        () => undefined,
      );
    loadNow.current = load;
    load();
    const timer = setInterval(load, 8000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);

  const full = running.length >= MAX_RUNNING_GAMES;

  const start = async (kind: string) => {
    setStarting(kind);
    try {
      router.push(await createGame(kind));
    } catch (error) {
      showError(error);
      setStarting('');
    }
  };

  const join = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const { kind } = await api(`/play?room=${code}`);
      if (!kind) throw new Error("There's no game with that code.");
      router.push(roomPath(kind, code));
    } catch (error) {
      showError(error);
    }
  };

  return (
    <>
      {running.length > 0 && (
        <>
          <h2 className={kit.sub}>Going on now</h2>
          <ul className={kit.running}>
            {running.map((game) => {
              const card = cardOf(game.kind);
              return (
                <li key={game.code}>
                  <Link href={roomPath(game.kind, game.code)} style={accent(card?.accent)}>
                    <span className={kit.live} aria-hidden="true" />
                    <span>
                      <strong>{card?.name || 'A game'}</strong>
                      <br />
                      {game.players} playing{game.paused ? ', paused' : game.phase === 'lobby' ? ', not started yet' : ''}
                    </span>
                    <b>{game.code}</b>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <Lounge />

      <h2 className={kit.sub}>{full ? 'Four games are going, which is the most at once' : 'Start a game'}</h2>
      <div className={kit.list}>
        {cards
          .filter((card) => !kinds || kinds.includes(card.kind))
          .map((card, i) => (
            <button
              key={card.kind}
              className={kit.card}
              style={{ ...accent(card.accent), '--i': i } as React.CSSProperties}
              disabled={full || !!starting}
              onClick={() => start(card.kind)}
            >
              <span className={kit.cardArt} aria-hidden="true">
                {card.Art && <card.Art />}
              </span>
              <span>
                <strong>{card.name}</strong>
                <small>{card.blurb}</small>
              </span>
              <em>{starting === card.kind ? 'Starting...' : 'New game'}</em>
            </button>
          ))}
      </div>

      <Link className={draw.banner} href="/games/draw">
        <span className={draw.squiggle} aria-hidden="true">
          <svg viewBox="0 0 120 60">
            <path d="M6 44 C 20 4, 34 4, 44 32 S 66 58, 78 26 S 104 6, 114 30" pathLength="1" />
          </svg>
        </span>
        <span>
          <strong>Draw for the TV</strong>
          <small>Doodle anything, and it goes up on the TV with your face.</small>
        </span>
        <em>Draw</em>
      </Link>

      <h2 className={kit.sub}>Leaderboards</h2>
      <div className={kit.boardPick}>
        {cards
          .filter((card) => !kinds || kinds.includes(card.kind))
          .map((card) => (
            <button key={card.kind} className={board === card.kind ? kit.on : undefined} aria-pressed={board === card.kind} onClick={() => setBoard(card.kind)}>
              {card.name}
            </button>
          ))}
      </div>
      <div style={accent(cardOf(board)?.accent)}>
        <Leaderboard key={board} kind={board} most={10} title="" />
        <p className={styles.hint}>Finish a game and the people who played show up here. Guests don&apos;t.</p>
      </div>

      <div className={kit.more}>
        <section>
          <h2>Join with a code</h2>
          <form className={styles.inline} onSubmit={join}>
            <input
              className={`${styles.input} ${styles.codeInput}`}
              aria-label="Game code"
              placeholder="Code"
              value={code}
              maxLength={4}
              autoComplete="off"
              onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            />
            <button className={styles.primary} disabled={code.length !== 4}>
              Join
            </button>
          </form>
        </section>
        <section>
          <h2>Someone far away?</h2>
          <p>Send them a link that lets them in, just like the QR code does.</p>
          <InviteLink code={null} />
        </section>
        <section>
          <h2>Show it on a TV</h2>
          <p>Up to four games at once, each with a QR code to scan. Whoever starts a game is its game master.</p>
          <Link className={styles.secondary} href="/tv">
            Open the TV screen
          </Link>
        </section>
        <section>
          <h2>{group.name} photos</h2>
          <p>Every game uses the same pool of faces. Add a photo and it becomes a cartoon.</p>
          <Link className={styles.secondary} href="/games/photos">
            Add or edit photos
          </Link>
        </section>
      </div>
      <p className={kit.owner}>
        <Link href="/owner">Owner</Link>
      </p>
    </>
  );
}
