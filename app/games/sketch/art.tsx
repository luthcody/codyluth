'use client';

import React, { useEffect, useRef } from 'react';
import styles from './sketch.module.scss';
import { Op, createInk } from './ink';

// A few doodles for the games page, drawn over and over by an invisible hand.
const circle = (cx: number, cy: number, r: number, from = 0, to = 6.4) =>
  Array.from({ length: 30 }, (_, i) => {
    const angle = from + ((to - from) * i) / 29;
    return [Math.round(cx + Math.cos(angle) * r), Math.round(cy + Math.sin(angle) * r)];
  }).flat();

const DOODLES: Op[][] = [
  // a smiling sun
  [
    ['s', 1, 4, 1, ...circle(500, 500, 210)],
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i): Op => ['s', 10 + i, 4, 1, Math.round(500 + Math.cos(i * 0.785) * 280), Math.round(500 + Math.sin(i * 0.785) * 280), Math.round(500 + Math.cos(i * 0.785) * 390), Math.round(500 + Math.sin(i * 0.785) * 390)]),
    ['s', 2, 0, 1, 430, 450, 432, 452],
    ['s', 3, 0, 1, 570, 450, 572, 452],
    ['s', 4, 2, 1, ...circle(500, 500, 110, 0.5, 2.64)],
  ],
  // a house
  [
    ['s', 1, 3, 1, 250, 800, 250, 480, 750, 480, 750, 800, 250, 800],
    ['s', 2, 2, 1, 200, 490, 500, 220, 800, 490],
    ['s', 3, 1, 1, 450, 800, 450, 620, 560, 620, 560, 800],
    ['s', 4, 4, 0, 610, 560, 690, 560, 690, 640, 610, 640, 610, 560],
  ],
  // a fish
  [
    ['s', 1, 5, 1, 760, 500, 640, 380, 460, 340, 300, 400, 200, 500, 300, 600, 460, 660, 640, 620, 760, 500, 860, 400, 860, 600, 760, 500],
    ['s', 2, 0, 1, 330, 470, 332, 472],
    ['s', 3, 1, 0, ...circle(130, 380, 26)],
    ['s', 4, 1, 0, ...circle(90, 270, 18)],
  ],
];

/** The moving picture on the games page: dots gathering into a doodle, again and again. */
export default function SketchArt() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // The pad is square whatever shape the box is, so the doodles aren't stretched.
    const fit = () => {
      const { width, height } = box.current!.getBoundingClientRect();
      const side = `${Math.floor(Math.min(width, height))}px`;
      canvas.current!.style.width = side;
      canvas.current!.style.height = side;
    };
    fit();
    window.addEventListener('resize', fit);
    const ink = createInk(canvas.current!);
    let n = 0;
    const next = () => {
      ink.draw(['c'], true);
      for (const op of DOODLES[n++ % DOODLES.length]) ink.feed(Math.max(160, (op.length - 4) * 22), [op]);
    };
    next();
    const timer = setInterval(next, 6500);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', fit);
      ink.destroy();
    };
  }, []);
  return (
    <div ref={box} className={styles.art} aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
