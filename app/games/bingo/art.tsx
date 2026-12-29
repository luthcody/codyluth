import React from 'react';
import styles from './bingo.module.scss';

/** A tiny bingo card that keeps stamping itself, for the games page and the lobby. */
export default function Art() {
  // The order the nine squares get stamped in, ending with a diagonal line.
  const order = [2, 5, 0, 7, 3, 1, 6, 8, 4];
  return (
    <span className={styles.art} aria-hidden="true">
      {order.map((step, i) => (
        <i key={i} style={{ '--i': step } as React.CSSProperties} />
      ))}
    </span>
  );
}
