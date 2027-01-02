'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@clerk/react';
import type { Section } from '../../lib/sections';
import games from '../games/games.module.scss';
import styles from './settings.module.scss';

/** The frame around every section of the settings: which ones this account may open, and the way out. */
export default function Settings({ children }: { children: React.ReactNode }) {
  const { getToken, signOut } = useAuth();
  const here = usePathname()?.split('/')[2];
  const [sections, setSections] = useState<Section[] | null>(null);
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    setProblem('');
    try {
      const response = await fetch('/api/account', { cache: 'no-store', headers: { Authorization: `Bearer ${await getToken()}` } });
      const body = await response.json();
      if (!response.ok) return setProblem(body.error);
      setSections(body.sections);
    } catch {
      setProblem("Can't reach the site. Check your connection.");
    }
  }, [getToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- asks the server once, when the page opens
    load();
  }, [load]);

  return (
    <>
      <div className={styles.bar}>
        <nav className={styles.sections} aria-label="Settings">
          {sections?.map(({ id, name }) => (
            <Link key={id} href={`/settings/${id}`} className={styles.section} aria-current={id === here ? 'page' : undefined}>
              {name}
            </Link>
          ))}
        </nav>
        <button className={games.textButton} onClick={() => signOut({ redirectUrl: '/login' })}>
          Log out
        </button>
      </div>
      {problem ? (
        <>
          <p className={games.error} role="alert">
            {problem}
          </p>
          <button className={games.secondary} onClick={load}>
            Try again
          </button>
        </>
      ) : !sections ? (
        <p role="status">Loading...</p>
      ) : sections.some(({ id }) => id === here) ? (
        children
      ) : (
        <p>{sections.length ? "Your account can't open this section." : "Your account doesn't have access to any settings yet."}</p>
      )}
    </>
  );
}
