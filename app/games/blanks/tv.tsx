'use client';

import React, { useEffect, useState } from 'react';
import { Settings, View, allFlippedAt, flipped, sentence } from '../../../lib/games/blanks/types';
import { useElapsed } from '../fibs/clock';
import { Countdown, PlayerFace, TvProps } from '../kit';
import styles from './blanks.module.scss';
import { Badge, Dots, Prompt, Ranking, Seats, Shower, Table, champions, listNames, nameOf } from './parts';

type Props = TvProps<View, Settings>;

/** Type as big as the card allows, for the longest thing it will have to hold. */
const fit = (length: number, width: number, height: number, most: number) =>
  ({ '--type': Math.min(most, 0.86 * Math.sqrt((width * height) / (Math.max(20, length) * 0.6 * 1.3))).toFixed(2) }) as React.CSSProperties;

/** The big screen: the question, the answers turning over one by one, and the score. It never knows whose card is whose. */
export default function Tv({ view, room, size }: Props) {
  const tall = size === 'half';
  return (
    <div className={styles.tv} data-size={size} data-rating={view.rating} data-phase={view.phase}>
      {view.phase === 'intro' ? (
        <div className={styles.tvIntro}>
          <Dots className={styles.bigDots} />
          <h2>{view.rating === 'adult' ? 'Adults only' : 'Dot Dot Dot'}</h2>
          <p>{view.rating === 'adult' ? 'This is the rude deck. Last chance to send anyone out.' : `Funniest card wins the round. First to ${view.target} wins the game.`}</p>
        </div>
      ) : view.phase === 'over' ? (
        <Over view={view} room={room} tall={tall} />
      ) : (
        <Round key={view.round} view={view} room={room} tall={tall} />
      )}
      {view.phase !== 'over' && <Seats view={view} players={room.players} />}
    </div>
  );
}

function Round({ view, room, tall }: Omit<Props, 'size'> & { tall: boolean }) {
  const elapsed = useElapsed(room, view.startedAt);
  const judging = view.phase === 'judge';
  const won = view.phase === 'win' ? view.entries.find((e) => e.id === view.winner) : null;
  const open = judging ? flipped(elapsed, view.entries.length) : view.entries.length;
  const ready = !judging || elapsed >= allFlippedAt(view.entries.length);
  // Once they're all over, it keeps going round them while the judge thinks.
  const later = Math.floor((elapsed - allFlippedAt(view.entries.length)) / 3500);
  const lit = won || (judging ? view.entries[ready ? Math.max(0, later) % view.entries.length : open - 1] : null) || null;
  // Answers of two cards are tall, so a big group's come nine at a time.
  const page = view.entries.some((e) => e.cards.length > 1) ? 9 : view.entries.length || 1;
  const from = Math.max(0, Math.floor(view.entries.findIndex((e) => e.id === lit?.id) / page)) * page;
  const longest = Math.max(view.prompt!.length, ...view.entries.map((e) => sentence(view.prompt!, e.cards).length));
  const judge = nameOf(room.players, view.judge);
  const winner = room.players.find((p) => p.id === won?.by);

  return (
    <div className={styles.tvRound}>
      {won && <Shower />}
      <Prompt prompt={view.prompt!} cards={lit?.cards} style={tall ? fit(longest, 86, 30, 6.4) : fit(longest, 45, 25, 4.8)} className={won ? styles.winning : undefined} />
      <div className={styles.tvSide}>
        <p className={styles.tvMeta}>
          <Badge rating={view.rating} />
          Round {view.round}, first to {view.target}
          {view.phase === 'play' && view.deadline !== null && <Countdown room={room} until={view.deadline} />}
        </p>
        {view.phase === 'play' && (
          <>
            <h2>
              {judge} is the judge
            </h2>
            <p>Everyone else, fill in the blank on your phone.</p>
            <div className={styles.pile} aria-hidden="true">
              {view.played.map((id, i) => (
                <span key={id} style={{ '--i': i, '--tilt': `${((i * 47) % 19) - 9}deg` } as React.CSSProperties}>
                  <Dots />
                </span>
              ))}
            </div>
          </>
        )}
        {judging && (
          <>
            <h2>{ready ? `${judge}, pick one` : 'The answers'}</h2>
            <Table entries={view.entries.slice(from, from + page)} open={open - from} lit={lit?.id ?? null} players={room.players} />
          </>
        )}
        {won && (
          <div className={styles.victor}>
            {winner && <PlayerFace player={winner} />}
            <h2>{winner?.name || 'Someone'}</h2>
            <p>wins the round</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Over({ view, room, tall }: Omit<Props, 'size'> & { tall: boolean }) {
  const [n, setN] = useState(0);
  const { length } = view.history;
  useEffect(() => {
    const timer = setInterval(() => setN((i) => i + 1), 6000);
    return () => clearInterval(timer);
  }, []);
  const best = champions(view, room.players);
  const won = length ? view.history[length - 1 - (n % length)] : null;
  return (
    <div className={styles.tvRound}>
      <Shower />
      {won && (
        <figure key={n} className={styles.replay}>
          <Prompt prompt={won.prompt} cards={won.cards} style={tall ? fit(sentence(won.prompt, won.cards).length, 86, 28, 6) : fit(sentence(won.prompt, won.cards).length, 45, 30, 4.8)} />
          <figcaption>{won.byName}’s winning card</figcaption>
        </figure>
      )}
      <div className={styles.tvSide}>
        <h2>{best.length ? `${listNames(best.map((p) => p.name))} ${best.length > 1 ? 'win' : 'wins'}!` : 'The end'}</h2>
        <Ranking view={view} players={room.players} />
      </div>
    </div>
  );
}
