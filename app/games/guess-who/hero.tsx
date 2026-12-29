import React, { useEffect, useState } from 'react';
import { Person } from '../../../lib/games/types';
import { burst, calm } from './effects';
import Face from './face';
import styles from './show.module.scss';
import Toon from './toon';

const TILES = 12;

/** The game's name, with letters that bounce in one after another. */
export function Title({ text }: { text: string }) {
  let index = 0;
  return (
    <h1 className={styles.title} aria-label={text}>
      {text.split(' ').map((word, w) => (
        <span key={w} className={styles.word} aria-hidden="true">
          {Array.from(word).map((letter, i) => (
            <span key={i} style={{ '--i': index++ } as React.CSSProperties}>
              {letter}
            </span>
          ))}
        </span>
      ))}
      <span className={styles.questionMark} aria-hidden="true">
        ?
      </span>
    </h1>
  );
}

/** A row of cards that plays by itself on the start screen. It shows the family once there are photos. */
export function Hero({ people = [] }: { people?: Person[] }) {
  const [down, setDown] = useState<number[]>([3, 8]);

  useEffect(() => {
    if (calm()) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      const tile = Math.floor(Math.random() * TILES);
      setDown((now) => (now.includes(tile) ? now.filter((t) => t !== tile) : [...now, tile].slice(-5)));
    }, 900);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className={styles.hero} aria-hidden="true">
      {Array.from({ length: TILES }, (_, i) => (
        <span
          key={i}
          className={`${styles.tile} ${i % 2 ? styles.red : styles.blue} ${down.includes(i) ? styles.tileDown : ''}`}
          style={{ '--i': i } as React.CSSProperties}
          onClick={(event) => {
            burst(event.clientX, event.clientY, [i % 2 ? '--team-red' : '--team-blue', '--accent']);
            setDown((now) => (now.includes(i) ? now.filter((t) => t !== i) : [...now, i]));
          }}
        >
          <span className={styles.tileFace}>
            {people.length ? <Face person={people[i % people.length]} /> : <Toon seed={i} />}
          </span>
        </span>
      ))}
    </div>
  );
}
