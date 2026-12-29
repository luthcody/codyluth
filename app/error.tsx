'use client'

import React from 'react';
import styles from './message.module.scss';

export default function PageError({
    reset,
}: {
    error: Error & { digest?: string }
    reset: () => void
}) {
    return (
      <div className={styles.message}>
        <h1>That broke.</h1>
        <p>Something went wrong loading this page.</p>
        <button className={styles.action} onClick={() => reset()}>Try again</button>
      </div>
    );
}
