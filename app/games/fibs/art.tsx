'use client';

import React from 'react';
import styles from './fibs.module.scss';
import Polygraph from './polygraph';

/** A small moving picture of the game: three answers, one of them getting caught. */
export default function Art() {
  return (
    <span className={styles.art} aria-hidden="true">
      <Polygraph className={styles.artTrace} nerves={0.45} />
      <span className={styles.artSlips}>
        <i />
        <i>
          <b>Fib</b>
        </i>
        <i />
      </span>
    </span>
  );
}
