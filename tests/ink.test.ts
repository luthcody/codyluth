import { expect, it } from 'vitest';
import { hexOf, inkFrom, isInk, isSize, seenOn } from '../lib/games/ink';
import { MAX_ZOOM, WHOLE, moved, unitsAt } from '../app/games/sketch/view';

it('stores any colour as a number, next to the six quick ones', () => {
  for (const hex of ['#000000', '#ff8800', '#ffffff', '#00000a']) {
    expect(isInk(inkFrom(hex))).toBe(true);
    expect(hexOf(inkFrom(hex))).toBe(hex);
  }
  expect(hexOf(5)).toBeNull();
  for (const bad of [-1, 6, 1.5, '1', null, NaN, 0xffffff, 0x2000000]) expect(isInk(bad), String(bad)).toBe(false);
  for (const bad of [-1, 4, '1', undefined]) expect(isSize(bad), String(bad)).toBe(false);
});

it('keeps every colour visible on dark and light pads, and leaves clear ones alone', () => {
  const [dark, light] = ['#050507', '#fffdf8'];
  expect(seenOn('#000000', dark)).not.toBe('#000000');
  expect(seenOn('#ffffff', light)).not.toBe('#ffffff');
  expect(seenOn('#ffffff', dark)).toBe('#ffffff');
  expect(seenOn('#000000', light)).toBe('#000000');
  expect(seenOn('#ff8800', dark)).toBe('#ff8800');
  expect(seenOn('#ff8800', light)).toBe('#ff8800');
});

it('zooms around the fingers and never past the edge of the paper', () => {
  const at = { x: 0.25, y: 0.75 };
  const near = moved(WHOLE, 2, at);
  expect(near.zoom).toBe(2);
  expect(unitsAt(near, at)).toEqual({ x: 250, y: 750 });

  // Dragging carries what was under the fingers along.
  const to = { x: 0.3, y: 0.7 };
  expect(unitsAt(moved(near, 1, at, to), to)).toEqual({ x: 250, y: 750 });

  expect(moved(near, 100, at).zoom).toBe(MAX_ZOOM);
  expect(moved(near, 0.01, at)).toEqual(WHOLE);
  expect(moved(near, 1, { x: 0, y: 0 }, { x: 9, y: -9 })).toEqual({ zoom: 2, x: 0, y: 500 });
  // A line may run on outside the window, but not off the paper.
  expect(unitsAt(near, { x: 1.2, y: -5 })).toEqual({ x: 725, y: 0 });
});
