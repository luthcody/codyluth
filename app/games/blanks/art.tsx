'use client';

import React from 'react';
import styles from './blanks.module.scss';
import { Dots } from './parts';

/** The moving picture on the games page: a card with a blank, and answers dropping into it. */
export default function Art() {
  return (
    <span className={styles.art} aria-hidden="true">
      <span className={styles.artCard}>
        <i />
        <i />
        <Dots />
      </span>
      <span className={styles.artAnswer}>a goose</span>
      <span className={styles.artAnswer}>gravy</span>
      <span className={styles.artAnswer}>socks</span>
    </span>
  );
}
