import React from 'react';
import styles from './art.module.scss';

const FACES = [
  { x: 22, votes: 1 },
  { x: 60, votes: 4 },
  { x: 98, votes: 2 },
];

/** A small picture of the game for the games page: votes pile up and the winner is crowned. It fills its box. */
export default function Art() {
  return (
    <svg className={styles.art} viewBox="0 0 120 100" aria-hidden="true">
      {FACES.map((face, f) => (
        <g key={f}>
          {Array.from({ length: face.votes }, (_, i) => (
            <circle key={i} className={styles.vote} cx={face.x} cy={56 - i * 10} r="3.6" style={{ '--i': f + i * 3 } as React.CSSProperties} />
          ))}
          <g className={f === 1 ? styles.winner : undefined}>
            <circle className={styles.face} cx={face.x} cy="80" r="14" />
            <circle className={styles.eye} cx={face.x - 5} cy="78" r="1.8" />
            <circle className={styles.eye} cx={face.x + 5} cy="78" r="1.8" />
            <path className={styles.smile} d={`M${face.x - 5} 85q5 5 10 0`} />
          </g>
        </g>
      ))}
      <path className={styles.crown} d="M49 12l-2-14 8 6 5-10 5 10 8-6-2 14z" />
    </svg>
  );
}
