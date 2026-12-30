// What a screensaver scene is given to play with. Scenes never touch React: they move
// ready-made faces about by setting numbers on them, and the screensaver draws those
// once a frame with transforms only, which even a slow TV browser can keep smooth.

import { Person } from '../../../lib/games/types';
import type { Artwork } from './gallery';

/** One face in a scene. `label` replaces the name under it, for scenes that show one. */
export type Actor = { person: Person; label?: string };

export type Sprite = {
  el: HTMLElement;
  person: Person;
  /** The middle of the face, in pixels from the top left of the screen. */
  x: number;
  y: number;
  /** Degrees. */
  rot: number;
  scale: number;
  alpha: number;
  /** Which face is in front. */
  z: number;
  /** Width in pixels before `scale`. Change it with `resize`. */
  size: number;
  vx: number;
  vy: number;
  /** Spare numbers for the scene's own use. */
  n: number[];
};

export type Stage = {
  /** The screen in pixels, and one hundredth of a 16:9 screen's width. */
  w: number;
  h: number;
  u: number;
  sprites: Sprite[];
  /** What holds the faces, for a scene that brings more than faces. Whatever is added goes when the scene does. */
  root: HTMLElement;
  /** Something to do when the scene is over, however it ends. */
  after(tidy: () => void): void;
  /** Big words on the screen. An empty string takes them away. */
  say(text: string): void;
  /** A pop of dots. */
  pop(x: number, y: number, count?: number): void;
  /** Confetti from both corners. */
  party(): void;
};

export type Champions = { game: string; rows: { person: Person; wins: number }[] };

/** What scenes can use besides the family's faces. */
export type Extras = { champions: Champions[]; drawings: Artwork[] };

export type Scene = {
  name: string;
  /** How long it plays, given how many faces it has. */
  seconds: number | ((cast: number) => number);
  /** Where the "scan to play" card must go so it isn't in the way. Either, when left out. */
  card?: 'top' | 'bottom';
  /** 'under' puts the words in the middle at the bottom, instead of beside the card. Needs card: 'top'. */
  words?: 'under';
  /** False when this scene can't play right now. */
  ready?(people: Person[], extras: Extras): boolean;
  /** True when it should play next instead of waiting its turn. `since` is how many scenes have played since it last did. */
  due?(people: Person[], extras: Extras, since: number): boolean;
  /** True when it has something that shouldn't wait for the scene now playing to finish. */
  breaking?(extras: Extras): boolean;
  /** Who is in it. At most MAX_CAST. */
  cast(people: Person[], extras: Extras): Actor[];
  /** Sets the faces up, and returns what to do on every frame. `t` is seconds since the start. */
  start(stage: Stage, extras: Extras): (dt: number, t: number) => void;
};

export const MAX_CAST = 24;
export const TAU = Math.PI * 2;

export const rand = (low: number, high: number) => low + Math.random() * (high - low);
export const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
/** Slow at both ends. */
export const ease = (p: number) => {
  const c = clamp(p, 0, 1);
  return c * c * (3 - 2 * c);
};
/** Arrives a little too far, then settles. */
export const spring = (p: number) => {
  const c = clamp(p, 0, 1) - 1;
  return 1 + c * c * (2.7 * c + 1.7);
};

export function shuffle<T>(items: T[]) {
  const mixed = items.slice();
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
}

/** Up to `most` different people. */
export const some = (people: Person[], most: number): Actor[] =>
  shuffle(people)
    .slice(0, Math.min(most, MAX_CAST))
    .map((person) => ({ person }));

/** Exactly `count` faces. A small family comes round again, in a new order each time. */
export function crowd(people: Person[], count: number): Actor[] {
  const actors: Actor[] = [];
  const wanted = Math.min(count, MAX_CAST);
  while (people.length && actors.length < wanted) actors.push(...some(people, wanted - actors.length));
  return actors;
}

export function resize(sprite: Sprite, size: number) {
  sprite.size = size;
  sprite.el.style.width = sprite.el.style.height = sprite.el.style.fontSize = `${size}px`;
}

/** Dresses a face up. The looks are in screensaver.module.scss. */
export const dress = (sprite: Sprite, role: string) => {
  sprite.el.dataset.role = role;
};

/** Keeps round faces from overlapping, and lets them knock each other away. `bounce` 1 loses no speed. */
export function knock(sprites: Sprite[], bounce: number) {
  for (let i = 0; i < sprites.length; i++) {
    for (let j = i + 1; j < sprites.length; j++) {
      const a = sprites[i];
      const b = sprites[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const apart = (a.size * a.scale + b.size * b.scale) / 2;
      const squared = dx * dx + dy * dy;
      if (squared >= apart * apart || squared === 0) continue;
      const distance = Math.sqrt(squared);
      const nx = dx / distance;
      const ny = dy / distance;
      const push = (apart - distance) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (closing >= 0) continue;
      const kick = (-(1 + bounce) * closing) / 2;
      a.vx -= kick * nx;
      a.vy -= kick * ny;
      b.vx += kick * nx;
      b.vy += kick * ny;
    }
  }
}

/** Keeps a face on the screen. Returns which walls it hit: 1 for a side, 2 for top or bottom, 3 for a corner. */
export function walls(sprite: Sprite, stage: Stage, bounce: number, floor = true) {
  const half = (sprite.size * sprite.scale) / 2;
  let hit = 0;
  if (sprite.x < half) {
    sprite.x = half;
    sprite.vx = Math.abs(sprite.vx) * bounce;
    hit |= 1;
  } else if (sprite.x > stage.w - half) {
    sprite.x = stage.w - half;
    sprite.vx = -Math.abs(sprite.vx) * bounce;
    hit |= 1;
  }
  if (sprite.y < half && sprite.vy < 0 && floor) {
    sprite.y = half;
    sprite.vy = Math.abs(sprite.vy) * bounce;
    hit |= 2;
  } else if (sprite.y > stage.h - half && floor) {
    sprite.y = stage.h - half;
    sprite.vy = -Math.abs(sprite.vy) * bounce;
    hit |= 2;
  }
  return hit;
}

/**
 * Deals scenes out like a shuffled pack: every one plays before any comes round again,
 * and the same one never plays twice in a row.
 */
export function dealer<T>(all: T[]) {
  let pack: T[] = [];
  let last: T | undefined;
  return (ready: (item: T) => boolean = () => true): T | undefined => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const at = pack.findIndex((item) => ready(item) && item !== last);
      if (at >= 0) return (last = pack.splice(at, 1)[0]);
      pack = shuffle(all);
    }
    // Only one scene can play right now, so it has to repeat.
    return (last = all.find(ready));
  };
}
