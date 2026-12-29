import React from 'react';
import styles from './demo.module.scss';

export default function Art() {
  return (
    <span className={styles.art}>
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} style={{ '--i': n } as React.CSSProperties}>
          {n}
        </i>
      ))}
    </span>
  );
}
