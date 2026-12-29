'use client';

import React, { useEffect, useRef } from 'react';
import { Person } from '../../../lib/games/types';
import { Face, calm } from '../kit';
import styles from './bingo.module.scss';

type Ball = { x: number; y: number; vx: number; vy: number; element: HTMLElement | null };

const MAX_BALLS = 26; // enough to look full; more would only slow an old TV down
const GRAVITY = 2.6;
const BOUNCE = 0.82;

/**
 * The glass ball the faces tumble in. Everything is measured with the ball's radius as 1,
 * so it works at any size. Air blows up from the bottom while the game runs; when the game
 * is paused the air stops and the faces settle in a heap.
 */
export default function Tumbler({ people, paused, kick }: { people: Person[]; paused: boolean; kick: number }) {
  const glass = useRef<HTMLDivElement>(null);
  const balls = useRef(new Map<string, Ball>());
  const live = useRef({ paused, kick, kicked: kick });
  useEffect(() => {
    live.current.paused = paused;
    live.current.kick = kick;
  }, [paused, kick]);

  const shown = people.slice(0, MAX_BALLS);
  const size = Math.max(0.15, Math.min(0.3, 0.92 / Math.sqrt(shown.length + 2))); // each face's radius
  const ids = shown.map((person) => person.id).join();

  useEffect(() => {
    const map = balls.current;
    const wanted = ids ? ids.split(',') : [];
    for (const id of Array.from(map.keys())) if (!wanted.includes(id)) map.delete(id);
    wanted.forEach((id, i) => {
      if (map.has(id)) return;
      const angle = i * 2.4;
      const reach = 0.15 + ((i * 0.37) % 0.5);
      map.set(id, { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, vx: Math.cos(angle * 3), vy: -1, element: null });
    });
    map.forEach((ball, id) => {
      ball.element = glass.current?.querySelector<HTMLElement>(`[data-ball="${id}"]`) || null;
    });
  }, [ids]);

  useEffect(() => {
    const map = balls.current;
    const still = calm();
    let frame = 0;
    let last = performance.now();
    let radius = 0;
    let measured = 0;

    const step = (dt: number, blowing: boolean) => {
      const all = Array.from(map.values());
      const limit = 1 - size;
      for (const ball of all) {
        ball.vy += GRAVITY * dt;
        if (blowing) {
          // Air from the bottom of the glass, strongest in the middle, with a slow swirl.
          if (ball.y > 0.25) ball.vy -= (5 + Math.random() * 7) * (1 - Math.abs(ball.x) * 0.6) * dt;
          ball.vx += -ball.y * 0.9 * dt + (Math.random() - 0.5) * 1.6 * dt;
        } else {
          ball.vx *= 1 - 1.2 * dt;
        }
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        const far = Math.hypot(ball.x, ball.y);
        if (far > limit) {
          const nx = ball.x / far;
          const ny = ball.y / far;
          ball.x = nx * limit;
          ball.y = ny * limit;
          const into = ball.vx * nx + ball.vy * ny;
          if (into > 0) {
            ball.vx -= (1 + BOUNCE) * into * nx;
            ball.vy -= (1 + BOUNCE) * into * ny;
          }
        }
      }
      for (let a = 0; a < all.length; a++) {
        for (let b = a + 1; b < all.length; b++) {
          const one = all[a];
          const two = all[b];
          const dx = two.x - one.x;
          const dy = two.y - one.y;
          const gap = Math.hypot(dx, dy) || 0.001;
          if (gap >= size * 2) continue;
          const nx = dx / gap;
          const ny = dy / gap;
          const overlap = (size * 2 - gap) / 2;
          one.x -= nx * overlap;
          one.y -= ny * overlap;
          two.x += nx * overlap;
          two.y += ny * overlap;
          const closing = (one.vx - two.vx) * nx + (one.vy - two.vy) * ny;
          if (closing > 0) {
            one.vx -= closing * nx * BOUNCE;
            one.vy -= closing * ny * BOUNCE;
            two.vx += closing * nx * BOUNCE;
            two.vy += closing * ny * BOUNCE;
          }
        }
      }
    };

    const place = () => {
      map.forEach((ball) => {
        if (!ball.element) return;
        const spin = ball.x * 70;
        ball.element.style.transform = `translate(${(ball.x * radius).toFixed(1)}px, ${(ball.y * radius).toFixed(1)}px) rotate(${spin.toFixed(1)}deg)`;
      });
    };

    const measure = (now: number) => {
      if (now - measured < 500 && radius) return;
      measured = now;
      radius = (glass.current?.clientWidth || 0) / 2;
    };

    if (still) {
      // No tumbling: let the faces fall into a heap once and leave them there.
      for (let i = 0; i < 400; i++) step(0.016, false);
      measure(Infinity);
      place();
      return;
    }

    const draw = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      measure(now);
      const state = live.current;
      if (state.kicked !== state.kick) {
        // A face has just been pulled out: everything left jumps.
        state.kicked = state.kick;
        map.forEach((ball) => {
          ball.vx += (Math.random() - 0.5) * 3;
          ball.vy -= 1.5 + Math.random() * 2;
        });
      }
      step(dt, !state.paused);
      place();
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [size, ids]);

  return (
    <div className={styles.tumbler} aria-hidden="true">
      <div ref={glass} className={styles.glass} style={{ '--ball': size } as React.CSSProperties}>
        {shown.map((person) => (
          <span key={person.id} data-ball={person.id} className={styles.tumbling}>
            <Face person={person} />
          </span>
        ))}
        <i className={styles.shine} />
      </div>
      <i className={styles.stand} />
    </div>
  );
}
