import { useCallback, useSyncExternalStore } from 'react';

/** What's going on with someone's picture. `finished` is true just after its cartoon is completed. */
export type LiveFace = { version: number; drawing: boolean; finished: boolean };

const WHILE_DRAWING_MS = 2500;
const OTHERWISE_MS = 8000;
const FINISHED_MS = 5000;

// Games keep a copy of each person from when they began, so faces ask here for anything newer.
// Every face on the page shares one request.
const faces = new Map<string, LiveFace>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let changes = 0; // an answer that was asked for before a change is out of date

function update(id: string, version: number, drawing: boolean) {
  const before = faces.get(id);
  if (before && version < before.version) return false; // old news
  if (before?.version === version && before.drawing === drawing) return false;
  const finished = !drawing && !!before?.drawing && version > before.version;
  faces.set(id, { version, drawing, finished });
  if (finished) {
    setTimeout(() => {
      const now = faces.get(id);
      if (now?.finished) faces.set(id, { ...now, finished: false });
      tell();
    }, FINISHED_MS);
  }
  return true;
}

const tell = () => listeners.forEach((listener) => listener());

/** Checks for new pictures now, such as after adding one. */
export async function checkFaces() {
  clearTimeout(timer);
  const before = ++changes;
  if (!document.hidden) {
    try {
      const response = await fetch('/api/games/people/changes', { cache: 'no-store' });
      const { people } = (await response.json()) as { people?: [string, number, boolean][] };
      if (before !== changes) return; // a newer check is on its way
      if (response.ok && people) {
        const seen = new Set(people.map(([id]) => id));
        let changed = false;
        for (const [id, version, drawing] of people) changed = update(id, version, drawing) || changed;
        faces.forEach((face, id) => {
          if (face.drawing && !seen.has(id)) changed = update(id, face.version, false) || changed;
        });
        if (changed) tell();
      }
    } catch {
      // Offline for a moment. The faces stay as they are.
    }
  }
  if (before !== changes || !listeners.size) return;
  const drawing = Array.from(faces.values()).some((face) => face.drawing);
  clearTimeout(timer);
  timer = setTimeout(checkFaces, drawing ? WHILE_DRAWING_MS : OTHERWISE_MS);
}

/** Passes on what a page has already found out, so faces needn't wait for the next check. */
export function tellFaces(people: { id: string; version?: number; drawing: boolean }[]) {
  let changed = false;
  for (const { id, version = 1, drawing } of people) changed = update(id, version, drawing) || changed;
  if (!changed) return;
  tell();
  checkFaces();
}

const onVisible = () => {
  if (!document.hidden) checkFaces();
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener('visibilitychange', onVisible);
    checkFaces();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    document.removeEventListener('visibilitychange', onVisible);
    clearTimeout(timer);
  };
}

export function useLiveFace(id: string) {
  return useSyncExternalStore(
    subscribe,
    useCallback(() => faces.get(id), [id]),
    () => undefined,
  );
}
