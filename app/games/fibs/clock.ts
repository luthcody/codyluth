import { useEffect, useRef, useState } from 'react';

type Clocked = { now: number; paused: boolean };

// When each update from the game arrived. Kept outside any one component, so a part of the
// screen that appears between two updates still knows how old the last one is.
const arrivals = new WeakMap<object, number>();
function seenAt(room: Clocked) {
  if (!arrivals.has(room)) arrivals.set(room, performance.now());
  return arrivals.get(room)!;
}

/**
 * How long ago `since` was on the game clock, in milliseconds, kept up to date a few times
 * a second. The game clock stops while the game is paused, and so does this.
 */
export function useElapsed(room: Clocked, since: number, every = 100) {
  const at = seenAt(room);
  const read = () => room.now - since + (room.paused ? 0 : performance.now() - at);
  const [elapsed, setElapsed] = useState(read);

  useEffect(() => {
    setElapsed(read());
    if (room.paused) return;
    const timer = setInterval(() => setElapsed(read()), every);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `read` only depends on these
  }, [room, since, every]);

  return Math.max(0, elapsed);
}

/** Counts a number up or down to its new value instead of jumping. */
export function useCounted(value: number, ms = 900) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / ms);
      const eased = 1 - (1 - t) ** 3;
      from.current = Math.round(start + (value - start) * eased);
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return shown;
}
