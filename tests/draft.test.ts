import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDraft, writeDraft } from '../app/games/sketch/draft';
import { Unsent, stillUnsent } from '../app/games/sketch/live';

describe('a drawing kept on the phone', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      get length() {
        return kept.size;
      },
      key: (i: number) => [...kept.keys()][i] ?? null,
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('comes back under its own name only, until it is forgotten or half a day old', () => {
    writeDraft('a', { ops: [1] });
    expect(readDraft('a')).toEqual({ ops: [1] });
    expect(readDraft('b')).toBeNull();
    vi.advanceTimersByTime(13 * 60 * 60 * 1000);
    expect(readDraft('a')).toBeNull();
    writeDraft('b', 1);
    writeDraft('b', null);
    expect(readDraft('b')).toBeNull();
  });

  it('keeps ten at most, and leaves everything else on the phone alone', () => {
    localStorage.setItem('games:who', '[]');
    for (let i = 0; i < 15; i++) {
      writeDraft(`n${i}`, i);
      vi.advanceTimersByTime(1000);
    }
    expect(readDraft('n4')).toBeNull();
    expect(readDraft('n5')).toBe(5);
    expect(readDraft('n14')).toBe(14);
    expect(localStorage.getItem('games:who')).toBe('[]');
  });
});

describe('strokes that were still on their way when the page was loaded again', () => {
  const batch = { seq: 4, ms: 50, ops: [['s', 1, 0, 1, 5, 5]] };
  const saved: Unsent = { batch, next: 5, waiting: [['u', 1]] };

  it('sends again only what the server has not got', () => {
    expect(stillUnsent(saved, 3)).toEqual(saved);
    expect(stillUnsent(saved, 4)).toEqual({ batch: null, next: 5, waiting: [['u', 1]] });
    // Saved a moment before the last of it went out: nothing is drawn twice.
    expect(stillUnsent(saved, 5)).toEqual({ batch: null, next: 6, waiting: [] });
    expect(stillUnsent(null, 0)).toEqual({ batch: null, next: 1, waiting: [] });
  });
});
