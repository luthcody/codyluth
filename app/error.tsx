'use client'

import React, { useEffect, useState } from 'react';
import { reloadOnce } from './fresh';
import styles from './message.module.scss';

/**
 * Shown when a page crashes. The usual cause is a page left open while a new release went live,
 * so the first thing to try is loading the page again, which needs nobody to press anything.
 */
export default function PageError({
    error,
}: {
    error: Error & { digest?: string }
    reset: () => void
}) {
    const [reloading, setReloading] = useState(true);
    useEffect(() => {
      console.error(error);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only known once the browser has been asked
      if (!reloadOnce()) setReloading(false);
    }, [error]);

    if (reloading)
      return (
        <div className={styles.message}>
          <p>Getting the latest version...</p>
        </div>
      );
    return (
      <div className={styles.message}>
        <h1>That broke.</h1>
        <p>Something went wrong loading this page.</p>
        <button className={styles.action} onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
}
