'use client';

import React from 'react';
import styles from './telephone.module.scss';
import { GameView, KitPlayer, PlayerFace, useClock } from '../kit';
import { Chain, Drawing, Entry, RANK_POINTS, Status, View } from '../../../lib/games/telephone/types';
import { Picture } from './picture';
import { Thumb } from './thumb';

export type Lookup = (id: string, name?: string) => { name: string; person?: KitPlayer['person'] };

/** Finds a player's face by id. Someone who has left keeps their name and gets an initial. */
export const lookup = (players: KitPlayer[]): Lookup => (id, name) => players.find((player) => player.id === id) || { name: name || 'Someone' };

/** "wrote", "drew" or "guessed", by where the step sits in its chain. */
export const verb = (entry: Entry, index: number) => (entry.kind === 'draw' ? 'drew' : index === 0 ? 'wrote' : 'guessed');

export const WORD = { write: 'Write', draw: 'Draw', guess: 'Guess' } as const;

/** The time one person has left, as a burning strip and a number. */
export function Timer({ room, deadline, seconds }: { room: GameView; deadline: number | null; seconds: number }) {
  const clock = useClock(room);
  if (deadline === null) return null;
  const left = clock.secondsLeft(deadline);
  const part = clock.fractionLeft(deadline, seconds * 1000);
  return (
    <div className={`${styles.timer} ${left <= 5 ? styles.urgent : ''}`} role="timer" aria-label={`${left} seconds left`}>
      <i style={{ transform: `scaleX(${part})` }} />
      <b key={left}>{left}</b>
    </div>
  );
}

const STATUS_WORD: Record<Status, string> = { waiting: 'has not looked yet', working: 'is busy', done: 'is done' };

/** Everyone in the order the chains travel, with how far each has got. */
export function Line({ view, players, me }: { view: View; players: KitPlayer[]; me?: string }) {
  const find = lookup(players);
  return (
    <ol className={styles.line}>
      {view.order
        .filter((id) => view.status[id])
        .map((id, i) => (
          <li key={id} className={`${styles[view.status[id]]} ${id === me ? styles.me : ''}`} style={{ '--i': i } as React.CSSProperties} aria-label={`${find(id).name} ${STATUS_WORD[view.status[id]]}`}>
            <PlayerFace player={find(id)} />
            <span>{find(id).name}</span>
            <em aria-hidden="true">{view.status[id] === 'done' ? '✓' : ''}</em>
          </li>
        ))}
    </ol>
  );
}

type CardProps = {
  entry: Entry;
  index: number;
  find: Lookup;
  /** Draw the picture stroke by stroke over this long. */
  replayMs?: number;
  /** Show how many votes it got. */
  counted?: boolean;
  best?: boolean;
  picked?: boolean;
  onPick?: () => void;
  disabled?: boolean;
};

/** One step of a chain: a note or a drawing, with who made it. */
export function Card({ entry, index, find, replayMs = 0, counted = false, best = false, picked = false, onPick, disabled }: CardProps) {
  const body = (
    <>
      <span className={styles.by}>
        <PlayerFace player={find(entry.by, entry.byName)} />
        <span>
          <b>{entry.byName}</b> {verb(entry, index)}
          {entry.auto ? ' (the game picked)' : ''}
        </span>
        {counted && entry.votes > 0 && <strong className={styles.votes}>{'♥'.repeat(Math.min(entry.votes, 5))}{entry.votes > 5 ? ` ${entry.votes}` : ''}</strong>}
      </span>
      {entry.kind === 'draw' ? <Picture sheet={entry.sheet} replayMs={replayMs} /> : <q className={styles.note}>{entry.text}</q>}
    </>
  );
  const classes = `${styles.card} ${styles[entry.kind]} ${best ? styles.best : ''} ${picked ? styles.picked : ''}`;
  const tilt = { '--tilt': `${((index * 37) % 5) - 2}deg`, '--i': index } as React.CSSProperties;
  if (!onPick) {
    return (
      <div className={classes} style={tilt}>
        {body}
      </div>
    );
  }
  return (
    <button type="button" className={`${classes} ${styles.pickable}`} style={tilt} onClick={onPick} disabled={disabled} aria-pressed={picked}>
      {body}
    </button>
  );
}

/** The scores, best first. */
export function Ladder({ view, players, most = 16 }: { view: View; players: KitPlayer[]; most?: number }) {
  const find = lookup(players);
  const rows = view.order.map((id) => ({ id, points: view.points[id] || 0 })).sort((a, b) => b.points - a.points);
  return (
    <ol className={styles.ladder}>
      {rows.slice(0, most).map((row, i) => (
        <li key={row.id} className={view.winners.includes(row.id) ? styles.winner : undefined} style={{ '--i': i } as React.CSSProperties}>
          <PlayerFace player={find(row.id)} />
          <span>{find(row.id).name}</span>
          <b>{row.points}</b>
        </li>
      ))}
    </ol>
  );
}

export function winnerLine(view: View, find: Lookup) {
  const names = view.winners.map((id) => find(id).name);
  if (!names.length) return 'No points at all. Everyone wins?';
  if (names.length === 1) return `${names[0]} wins!`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} share the win!`;
}

/** How a chain began and where it ended up. */
export function Journey({ chain }: { chain: Pick<Chain, 'entries' | 'survived'> }) {
  const first = chain.entries[0];
  const texts = chain.entries.filter((entry) => entry.kind === 'text');
  const end = texts[texts.length - 1];
  if (!first || !end || end === first) return null;
  return (
    <p className={`${styles.journey} ${chain.survived ? styles.survived : ''}`}>
      <span>{first.text}</span>
      <i aria-hidden="true">→</i>
      <span>{end.text}</span>
      <strong>{chain.survived ? 'It survived!' : 'Lost on the line'}</strong>
    </p>
  );
}

const PLACES = ['1st', '2nd', '3rd'];

/** The best drawings of the game, first place first. */
export function Podium({ top, find, most = 5 }: { top: Drawing[]; find: Lookup; most?: number }) {
  return (
    <ol className={styles.podium}>
      {top.slice(0, most).map((drawing, i) => (
        <li key={drawing.sheet} data-rank={drawing.rank} style={{ '--i': i } as React.CSSProperties}>
          <Thumb sheet={drawing.sheet} />
          <b className={styles.medal}>{PLACES[(drawing.rank || 1) - 1]}</b>
          <span className={styles.caption}>
            <PlayerFace player={find(drawing.by, drawing.byName)} />
            <span>
              <strong>{drawing.byName}</strong> +{RANK_POINTS[(drawing.rank || 1) - 1]}
              {drawing.prompt ? <small>{drawing.prompt}</small> : null}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
