import { describe, expect, it } from 'vitest';
import { scenes } from '../app/tv/screensaver/scenes';
import { MAX_CAST, crowd, dealer, some } from '../app/tv/screensaver/stage';
import type { Person } from '../lib/games/types';

const family = (count: number): Person[] =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `Person ${i}`, focus: { x: 50, y: 30, zoom: 1 } }));

describe('the TV screensaver', () => {
  it('plays every scene before any comes round again, and never the same one twice running', () => {
    const deal = dealer(['a', 'b', 'c', 'd']);
    const played = Array.from({ length: 40 }, () => deal());
    for (let i = 0; i < played.length; i += 4) expect(new Set(played.slice(i, i + 4)).size).toBe(4);
    played.forEach((scene, i) => i && expect(scene).not.toBe(played[i - 1]));
  });

  it('skips scenes that are not ready, and repeats when only one is', () => {
    const deal = dealer(['a', 'b', 'c']);
    for (let i = 0; i < 10; i++) expect(deal((scene) => scene === 'b')).toBe('b');
    expect(deal(() => false)).toBeUndefined();
  });

  it('fills a crowd from a small family without leaving anyone out', () => {
    const faces = crowd(family(3), 10);
    expect(faces).toHaveLength(10);
    expect(new Set(faces.map((face) => face.person.id)).size).toBe(3);
    expect(crowd(family(40), 99)).toHaveLength(MAX_CAST);
    expect(crowd([], 5)).toEqual([]);
    expect(new Set(some(family(8), 5).map((face) => face.person.id)).size).toBe(5);
  });

  it('gives every scene a cast it can use, whatever the size of the family', () => {
    const art = (id: string) => ({ id, name: 'Person 0', title: '', at: 1, by: family(1)[0], strokes: [[1, 1, 10, 10, 500, 500]] });
    const extras = { champions: [{ game: 'Family Bingo', rows: [{ person: family(1)[0], wins: 2 }] }], drawings: ['a', 'b', 'c'].map(art) };
    for (const count of [1, 2, 5, 14, 60]) {
      for (const scene of scenes) {
        const cast = scene.cast(family(count), extras);
        expect(cast.length, `${scene.name} with ${count}`).toBeGreaterThan(0);
        expect(cast.length, `${scene.name} with ${count}`).toBeLessThanOrEqual(MAX_CAST);
      }
    }
    expect(scenes.find((scene) => scene.name === 'podium')!.ready!(family(5), { champions: [], drawings: [] })).toBe(false);
    expect(new Set(scenes.map((scene) => scene.name)).size).toBe(scenes.length);
  });
});
