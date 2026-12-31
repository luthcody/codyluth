// Keeps an unfinished drawing on the phone while it's being made, so it comes back when the
// page is loaded again: by accident, by the phone, or because a new release came out.

import { useEffect, useRef, useState } from 'react';

const PREFIX = 'drawing:';
const EVERY_MS = 400;
const KEEP_MS = 12 * 60 * 60 * 1000;
const MOST = 10; // a drawing can take 150 KB, and a phone gives a site about 5 MB

/** The drawing saved under this name, or null. */
export function readDraft<T>(name: string): T | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + name) || 'null');
    return saved && Date.now() - saved.at < KEEP_MS ? saved.data : null;
  } catch {
    return null;
  }
}

/** Saves a drawing, or forgets it when there's nothing in it. Old ones that nobody came back for go too. */
export function writeDraft(name: string, data: unknown) {
  try {
    if (data === null) return localStorage.removeItem(PREFIX + name);
    if (!localStorage.getItem(PREFIX + name)) sweep();
    localStorage.setItem(PREFIX + name, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // Private browsing, or no room: it just isn't kept.
  }
}

function sweep() {
  const found: { key: string; at: number }[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (!key.startsWith(PREFIX)) continue;
    let at = 0;
    try {
      at = Number(JSON.parse(localStorage.getItem(key)!).at) || 0;
    } catch {
      // Unreadable, so it counts as old.
    }
    found.push({ key, at });
  }
  found.sort((a, b) => b.at - a.at);
  found.forEach(({ key, at }, i) => (i >= MOST - 1 || Date.now() - at > KEEP_MS) && localStorage.removeItem(key));
}

export type Keeper = {
  /** Something was drawn. It's saved in a moment. */
  changed(): void;
};

/** Saves what `now` returns shortly after each change, and at once when the page goes away. Null forgets it. */
export function createKeeper(name: string, now: () => unknown) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = undefined;
    writeDraft(name, now());
  };
  const onHide = () => document.hidden && save();
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', onHide);
  return {
    changed() {
      timer ||= setTimeout(save, EVERY_MS);
    },
    stop() {
      save();
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', onHide);
    },
  };
}

/** What was saved under `name` when this appeared. It's read once. */
export function useSaved<T>(name: string): T | null {
  const [saved] = useState(() => readDraft<T>(name));
  return saved;
}

/** Keeps `name` saved for as long as this is on the screen. `now` must read refs, not state. */
export function useKeeper(name: string, now: () => unknown) {
  const keeper = useRef<Keeper | null>(null);
  useEffect(() => {
    const made = createKeeper(name, now);
    keeper.current = made;
    return () => made.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  return keeper;
}
