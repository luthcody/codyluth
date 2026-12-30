import { useEffect, useMemo, useRef, useState } from 'react';
import { GameView } from '../../../lib/games/kit/types';
import { CROWN_AT_MS, DRUM_MS, RoundResult, View, landingOrder } from '../../../lib/games/most-likely/types';
import { Layer, createLayer } from './fx';

/**
 * The game clock in milliseconds, kept running between updates from the server. It's the
 * server's clock rather than the device's, so every screen plays the reveal in step, and
 * it stands still while the game is paused.
 */
export function useGameNow(room: GameView, everyMs = 200) {
  const anchor = useRef({ game: room.now, local: 0, paused: room.paused });
  const read = () => {
    const a = anchor.current;
    return a.paused ? a.game : a.game + (performance.now() - a.local);
  };
  const [now, setNow] = useState(room.now);

  useEffect(() => {
    const running = read();
    // Updates arrive a little late and unevenly. Don't let one pull the clock backwards
    // unless it's far off, which means the game was paused or this device slept.
    const game = !room.paused && !anchor.current.paused && anchor.current.local && Math.abs(running - room.now) < 1500 ? Math.max(running, room.now) : room.now;
    anchor.current = { game, local: performance.now(), paused: room.paused };
    setNow(game);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.now, room.paused]);

  useEffect(() => {
    if (room.paused) return;
    const timer = setInterval(() => setNow(read()), everyMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.paused, everyMs]);

  return now;
}

export type RevealStep = 'drum' | 'count' | 'crown';

/** Where the reveal has got to: which votes have landed, and whether the winner is crowned yet. */
export function useReveal(view: View, now: number) {
  const result = view.result;
  const order = useMemo(() => (result ? landingOrder(result) : []), [result]);
  const elapsed = result && view.revealedAt !== null ? now - view.revealedAt : 0;
  const landed = order.filter((vote) => vote.at <= elapsed);
  const counts: Record<string, number> = {};
  for (const vote of landed) counts[vote.personId] = (counts[vote.personId] || 0) + 1;
  const step: RevealStep = elapsed < DRUM_MS ? 'drum' : elapsed < CROWN_AT_MS ? 'count' : 'crown';
  return { step, order, landed, counts, elapsed };
}

/** An effects layer over the element the returned ref is put on. */
export function useLayer<T extends HTMLElement>(unit?: () => number) {
  const host = useRef<T>(null);
  const layer = useRef<Layer | null>(null);
  const measure = useRef(unit);
  useEffect(() => {
    measure.current = unit;
  }, [unit]);
  useEffect(() => {
    if (!host.current) return;
    const made = createLayer(host.current, () => measure.current?.() ?? 10);
    layer.current = made;
    return () => {
      made.destroy();
      layer.current = null;
    };
  }, []);
  return { host, layer };
}

/** Runs `effect` once each time `value` changes after the first render, with the value it had before. */
export function useChange<T>(value: T, effect: (before: T) => void) {
  const before = useRef(value);
  const run = useRef(effect);
  useEffect(() => {
    run.current = effect;
  }, [effect]);
  useEffect(() => {
    const old = before.current;
    before.current = value;
    if (old !== value) run.current(old);
  }, [value]);
}

export const nameOf = (view: View, id: string) => (view.people || view.lineup).find((p) => p.id === id)?.name || 'Someone';

/** "Nana", "Nana and Pops", "Nana, Pops and Mia". */
export function listNames(names: string[]) {
  if (names.length < 2) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export const winnersLine = (view: View, result: RoundResult) => listNames(result.winners.map((id) => nameOf(view, id)));
