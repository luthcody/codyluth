'use client';

import React from 'react';
import { FibsView } from '../../../lib/games/fibs/game';
import { Person } from '../../../lib/games/types';
import { Face, usePeople } from '../kit';
import { useElapsed } from './clock';
import styles from './fibs.module.scss';

export type Clocked = { now: number; paused: boolean };
/** A player as the games base knows them. `person` is who they picked themselves as, once the base sends it. */
type Known = { id: string; name: string; person?: Person | null };
export type Photo = (player: { id: string; name: string }) => Person | null;
export type ViewPlayer = FibsView['players'][number];

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

/** "Ann", "Ann and Bob", "Ann, Bob and Cy". */
export const listNames = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/**
 * Finds each player's photo: the family member they picked when they joined, or failing
 * that someone in the family pool with their name. A first name is enough when only one
 * person in the pool has it.
 */
export function usePhotos(players: Known[] = []): Photo {
  const people = usePeople() || [];
  const tidy = (name: string) => name.trim().toLowerCase();
  return ({ id, name }) => {
    const picked = players.find((p) => p.id === id)?.person;
    if (picked) return picked;
    const exact = people.filter((p) => tidy(p.name) === tidy(name));
    if (exact.length) return exact[0];
    const first = people.filter((p) => tidy(p.name).split(' ')[0] === tidy(name).split(' ')[0]);
    return first.length === 1 ? first[0] : null;
  };
}

// Ids that differ by one letter still land far apart on the colour wheel.
const hueOf = (id: string) => (Array.from(id).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) * 137) % 360;

export function Avatar({ player, person, className }: { player: { id: string; name: string }; person: Person | null; className?: string }) {
  return (
    <span className={cx(styles.avatar, className)} style={{ '--hue': hueOf(player.id) } as React.CSSProperties}>
      {person ? <Face person={person} /> : <b>{player.name.charAt(0).toUpperCase()}</b>}
    </span>
  );
}

/** A headline whose letters drop in one after another. */
export function Letters({ text }: { text: string }) {
  let count = 0;
  return (
    <span className={styles.letters} aria-label={text}>
      {text.split(' ').map((word, w) => (
        <span key={w} aria-hidden="true">
          {Array.from(word).map((letter, i) => (
            <i key={i} style={{ animationDelay: `${count++ * 38}ms` }}>
              {letter}
            </i>
          ))}
        </span>
      ))}
    </span>
  );
}

/** A burning fuse: how much time this part of the game has left. */
export function Fuse({ room, from, until }: { room: Clocked; from: number; until: number | null }) {
  const elapsed = useElapsed(room, from, 250);
  if (until === null || until <= from) return null;
  const left = Math.max(0, until - from - elapsed);
  const seconds = Math.ceil(left / 1000);
  return (
    <span className={cx(styles.fuse, seconds <= 10 && styles.fuseLow)} role="timer" aria-label={`${seconds} seconds left`}>
      <span className={styles.fuseLine}>
        <i style={{ transform: `scaleX(${left / (until - from)})` }} />
        <b style={{ left: `${(left / (until - from)) * 100}%` }} />
      </span>
      <em>{seconds}</em>
    </span>
  );
}

export const TypingDots = () => (
  <span className={styles.typing} aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);

/** Everyone who has something to do, and whether they've done it. */
export function Booths({
  players,
  photo,
  doneLabel,
  skip,
  me,
}: {
  players: ViewPlayer[];
  photo: Photo;
  doneLabel: string;
  skip?: string | null;
  me?: string;
}) {
  const shown = players.filter((p) => p.id !== skip);
  return (
    <ul className={styles.booths} data-many={shown.length > 6 ? 'yes' : undefined}>
      {shown.map((player, i) => (
        <li
          key={player.id}
          className={cx(styles.booth, player.done && styles.boothDone, player.away && styles.boothAway, player.id === me && styles.boothMe)}
          style={{ animationDelay: `${i * 60}ms` }}
        >
          <Avatar player={player} person={photo(player)} />
          <span className={styles.boothName}>{player.name}</span>
          <span className={styles.boothState}>{player.done ? doneLabel : player.away ? 'Away' : <TypingDots />}</span>
        </li>
      ))}
    </ul>
  );
}

/** The ink stamp that settles each answer. */
export function Stamp({ truth, small }: { truth: boolean; small?: boolean }) {
  return (
    <span className={cx(styles.stamp, truth ? styles.stampTrue : styles.stampFib, small && styles.stampSmall)}>
      <span>{truth ? 'True' : 'Fib'}</span>
    </span>
  );
}
