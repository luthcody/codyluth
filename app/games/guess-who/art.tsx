import React from 'react';
import styles from '../games.module.scss';

/** Guess Who's picture on the games page: a little board with a few faces flipped down. */
export default function Art() {
  return (
    <span className={`${styles.miniBoard} ${styles.miniBoardArt}`}>
      {Array.from({ length: 12 }, (_, i) => (
        <i key={i} className={[1, 4, 6, 11].includes(i) ? styles.miniDown : undefined} />
      ))}
    </span>
  );
}
