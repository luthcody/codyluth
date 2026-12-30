import React from 'react';
import { MiniKind } from '../../../lib/games/mini/types';
import styles from './mini.module.scss';

/** Rock, paper and scissors as solid shapes, so they read at any size. */
export function Thing({ kind }: { kind: 'rock' | 'paper' | 'scissors' }) {
  if (kind === 'rock')
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M8 42 14 22 30 10l16 5 11 17-3 17-15 7H18z" fill="currentColor" />
        <path d="m14 22 14 6 18-13M28 28l-2 27M28 28l26 21" fill="none" stroke="var(--on)" strokeWidth="3" strokeLinejoin="round" opacity=".45" />
      </svg>
    );
  if (kind === 'paper')
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M13 6h27l12 12v40H13z" fill="currentColor" />
        <path d="M40 6v12h12M21 28h23M21 37h23M21 46h15" fill="none" stroke="var(--on)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" opacity=".5" />
      </svg>
    );
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round">
      <circle cx="17" cy="48" r="8" />
      <circle cx="47" cy="48" r="8" />
      <path d="M22 41 44 7M42 41 20 7" />
    </svg>
  );
}

/** A cross for one seat, a nought for the other. */
export const Mark = ({ seat }: { seat: 0 | 1 }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="11" strokeLinecap="round">
    {seat === 0 ? <path d="M14 14l36 36M50 14 14 50" pathLength="1" /> : <circle cx="32" cy="32" r="20" pathLength="1" />}
  </svg>
);

const Ttt = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" strokeWidth="5" strokeLinecap="round">
    <path d="M23 6v52M41 6v52M6 23h52M6 41h52" stroke="currentColor" strokeWidth="3.5" />
    <path d="m9 9 8 8m0-8-8 8M28 28l8 8m0-8-8 8" stroke="var(--seat0)" />
    <circle cx="51" cy="13" r="4.5" stroke="var(--seat1)" />
    <circle cx="13" cy="51" r="4.5" stroke="var(--seat1)" />
  </svg>
);

const Four = () => (
  <span className={styles.iconFour} aria-hidden="true">
    {Array.from({ length: 9 }, (_, i) => (
      <i key={i} data-seat={[4, 6].includes(i) ? 0 : [2, 7, 8].includes(i) ? 1 : undefined} />
    ))}
  </span>
);

const Boxes = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <path d="M12 12h20v20H12z" fill="var(--seat0)" />
    <path d="M32 32h20v20H32z" fill="var(--seat1)" />
    <path d="M12 12h20v20H12zM32 32h20v20H32z" fill="none" stroke="currentColor" strokeWidth="4" />
    {[12, 32, 52].flatMap((x) => [12, 32, 52].map((y) => <circle key={`${x},${y}`} cx={x} cy={y} r="4.5" fill="currentColor" />))}
  </svg>
);

const Race = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round">
    <circle cx="28" cy="28" r="18" />
    <path d="m42 42 14 14M21 33c4 5 10 5 14 0" />
    <path d="M22 23v2M34 23v2" stroke="var(--seat1)" strokeWidth="6" />
  </svg>
);

export const MINIS: { kind: MiniKind; name: string; blurb: string; Icon: () => React.ReactNode }[] = [
  { kind: 'rps', name: 'Rock Paper Scissors', blurb: 'First to three.', Icon: () => <Thing kind="scissors" /> },
  { kind: 'ttt', name: 'Tic-Tac-Toe', blurb: 'First to two rounds.', Icon: Ttt },
  { kind: 'four', name: 'Four in a Row', blurb: 'Drop discs, line up four.', Icon: Four },
  { kind: 'boxes', name: 'Dots and Boxes', blurb: 'Close a box, go again.', Icon: Boxes },
  { kind: 'race', name: 'Face Race', blurb: 'Find 12 faces, fast.', Icon: Race },
];

export const miniOf = (kind: MiniKind) => MINIS.find((mini) => mini.kind === kind)!;
