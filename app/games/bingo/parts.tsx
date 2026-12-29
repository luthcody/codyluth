import React, { useEffect, useRef, useState } from 'react';
import { GameView, KitPlayer } from '../../../lib/games/kit/types';
import { BingoStage } from '../../../lib/games/bingo';
import styles from './bingo.module.scss';

const LETTERS = ['B', 'I', 'N', 'G', 'O'];

/** The word BINGO as five tumbling tiles. */
export function Tiles({ lively = false, className = '' }: { lively?: boolean; className?: string }) {
  return (
    <span className={`${styles.tiles} ${lively ? styles.lively : ''} ${className}`} role="img" aria-label="Bingo">
      {LETTERS.map((letter, i) => (
        <i key={letter} style={{ '--i': i } as React.CSSProperties}>
          {letter}
        </i>
      ))}
    </span>
  );
}

const BLOTS = [
  '47% 53% 56% 44% / 52% 45% 55% 48%',
  '55% 45% 48% 52% / 46% 54% 46% 54%',
  '50% 50% 44% 56% / 56% 48% 52% 44%',
  '44% 56% 52% 48% / 50% 56% 44% 50%',
];

/** The ink mark on a stamped square. Each square gets its own slightly different blot. */
export function Stamp({ index, still = false }: { index: number; still?: boolean }) {
  const turn = ((index * 47) % 50) - 25;
  return (
    <span
      className={`${styles.stamp} ${still ? styles.still : ''}`}
      style={{ '--turn': `${turn}deg`, borderRadius: BLOTS[index % BLOTS.length] } as React.CSSProperties}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24">
        <path d="M12 2.6l2.7 6 6.5.6-4.9 4.4 1.5 6.4L12 16.6 6.2 20l1.5-6.4-4.9-4.4 6.5-.6z" />
      </svg>
    </span>
  );
}

/**
 * The game clock, kept running between updates from the server. It stops while the game is
 * paused, and doesn't depend on the phone's own clock being right.
 */
export function useGameNow(room: Pick<GameView, 'now' | 'paused'>) {
  const anchor = useRef({ now: room.now, at: 0 });
  if (anchor.current.now !== room.now || !anchor.current.at) {
    anchor.current = { now: room.now, at: typeof performance === 'undefined' ? 0 : performance.now() };
  }
  const paused = room.paused;
  return () => (paused ? anchor.current.now : anchor.current.now + performance.now() - anchor.current.at);
}

/** Whole seconds until a moment on the game clock, counting down on its own. Null when there's nothing to wait for. */
export function useSecondsLeft(now: () => number, until: number | null) {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => redraw((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until - now()) / 1000)) : null;
}

/** A ring that empties as a moment gets closer. Driven by CSS, so it stays smooth between updates. */
export function Ring({ until, length, now, paused }: { until: number | null; length: number; now: number; paused: boolean }) {
  // Worked out once for each wait: the animation keeps its own time after that.
  const start = useRef({ until, done: 0 });
  if (start.current.until !== until || !start.current.done) {
    start.current = { until, done: until ? Math.max(1, Math.min(length, length - (until - now))) : 0 };
  }
  if (!until) return null;
  const done = start.current.done;
  return (
    <svg
      key={until}
      className={`${styles.ring} ${paused ? styles.stopped : ''}`}
      viewBox="0 0 100 100"
      style={{ '--length': `${length}ms`, '--done': `${-done}ms` } as React.CSSProperties}
      aria-hidden="true"
    >
      <circle cx="50" cy="50" r="47" pathLength={100} />
    </svg>
  );
}

export const goalText = (stage: BingoStage) => (stage === 'line' ? 'a line' : 'the whole card');
export const winText = (stage: BingoStage) => (stage === 'line' ? 'Line!' : 'Full card!');

export const nameOf = (players: KitPlayer[], id: string) => players.find((p) => p.id === id)?.name || 'Someone';

/** "Ann", "Ann and Bo", "Ann, Bo and Cy". */
export function listNames(names: string[]) {
  if (names.length < 2) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
