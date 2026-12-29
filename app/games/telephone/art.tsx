'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './telephone.module.scss';
import { Op, createInk } from '../sketch/ink';

// The games page picture: a doodle and the guesses it turns into, wrong a little more each time.
const ROUNDS: { words: string[]; ops: Op[] }[] = [
  {
    words: ['a cat', 'a fox?', 'a pointy potato'],
    ops: [
      ['s', 1, 4, 1, 300, 420, 320, 240, 420, 360, 580, 360, 680, 240, 700, 420, 720, 560, 640, 700, 500, 740, 360, 700, 280, 560, 300, 420],
      ['s', 2, 0, 1, 420, 500, 424, 504],
      ['s', 3, 0, 1, 580, 500, 584, 504],
      ['s', 4, 2, 0, 470, 600, 500, 630, 530, 600],
      ['s', 5, 0, 0, 380, 610, 240, 580],
      ['s', 6, 0, 0, 620, 610, 760, 580],
    ],
  },
  {
    words: ['a rocket', 'a pencil?', 'a sad carrot'],
    ops: [
      ['s', 1, 3, 1, 500, 160, 600, 320, 600, 640, 400, 640, 400, 320, 500, 160],
      ['s', 2, 2, 1, 400, 560, 300, 720, 400, 680],
      ['s', 3, 2, 1, 600, 560, 700, 720, 600, 680],
      ['s', 4, 4, 1, 450, 660, 500, 820, 550, 660],
      ['s', 5, 0, 0, 470, 380, 530, 380, 530, 440, 470, 440, 470, 380],
    ],
  },
];

/** The moving picture on the games page: a drawing, and what it gets mistaken for. */
export default function TelephoneArt() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [caption, setCaption] = useState({ round: 0, word: 0 });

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
    let round = 0;
    let beat = 0;
    const next = () => {
      const word = beat % 3;
      if (word === 0) {
        if (beat) round = (round + 1) % ROUNDS.length;
        ink.draw(['c'], true);
        ROUNDS[round].ops.forEach((op, i) => ink.feed(i ? 320 : 700, [op]));
      }
      setCaption({ round, word });
      beat += 1;
    };
    next();
    const timer = setInterval(next, 2600);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', fit);
      ink.destroy();
    };
  }, []);

  return (
    <div ref={box} className={styles.art}>
      <canvas ref={canvas} />
      <span key={`${caption.round}${caption.word}`} className={styles.artWord} data-n={caption.word}>
        {ROUNDS[caption.round].words[caption.word]}
      </span>
    </div>
  );
}
