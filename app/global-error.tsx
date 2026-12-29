'use client'

import React, { useEffect } from 'react';
import { reloadOnce } from './fresh';
import '../static/global.scss'
import styles from './message.module.scss';

export default function GlobalError({
    error,
}: {
    error: Error & { digest?: string }
    reset: () => void
}) {
    // Usually a page left open across a release: load it again, once.
    useEffect(() => {
      console.error(error);
      reloadOnce();
    }, [error]);
    return (
      <html lang="en">
        <body>
          <div className={styles.message}>
            <h1>That broke.</h1>
            <p>Something went wrong loading this page.</p>
            <button className={styles.action} onClick={() => window.location.reload()}>Try again</button>
          </div>
        </body>
      </html>
    );
}
