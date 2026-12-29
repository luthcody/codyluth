import React, { useEffect, useMemo, useState } from 'react';
import styles from './kit.module.scss';

type Timed = { now: number; paused: boolean };

/**
 * The game clock in the browser. It follows the server's clock rather than the phone's,
 * and stands still while the game is paused. Re-renders about four times a second.
 */
export function useClock(room: Timed) {
  // How far this device's clock is from the game's, measured each time an update arrives.
  // Reading the clock here is on purpose: only a new update may change the answer.
  // eslint-disable-next-line react-hooks/purity
  const ahead = useMemo(() => Date.now() - room.now, [room]);
  const [, setBeat] = useState(0);
  useEffect(() => {
    if (room.paused) return;
    const timer = setInterval(() => setBeat((beat) => beat + 1), 250);
    return () => clearInterval(timer);
  }, [room.paused]);

  const now = () => (room.paused ? room.now : Date.now() - ahead);
  return {
    now,
    /** Whole seconds until a deadline from your state, never below zero. */
    secondsLeft: (deadline: number) => Math.max(0, Math.ceil((deadline - now()) / 1000)),
    /** From 1 (just started) down to 0 (time's up), for a bar or a ring. */
    fractionLeft: (deadline: number, lengthMs: number) => Math.min(1, Math.max(0, (deadline - now()) / lengthMs)),
  };
}

/** A plain countdown: the seconds left, which turn urgent for the last five. */
export function Countdown({ room, until, className = '' }: { room: Timed; until: number; className?: string }) {
  const left = useClock(room).secondsLeft(until);
  return (
    <span className={`${styles.countdown} ${left <= 5 ? styles.urgent : ''} ${className}`} role="timer" aria-label={`${left} seconds left`}>
      <span key={left}>{left}</span>
    </span>
  );
}
