'use client';

import React, { useEffect, useState } from 'react';
import styles from '../games.module.scss';
import { api } from '../guess-who/api';
import FamilyCode from '../guess-who/family-code';

/**
 * Keeps a page for the family only: it shows the family code form until this device
 * has signed in, then its children. Scanning a QR code from the TV signs a device in too.
 */
export function FamilyGate({ children, signedOut = false }: { children: React.ReactNode; signedOut?: boolean }) {
  const [session, setSession] = useState<{ configured: boolean; signedIn: boolean } | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    api('/session').then(setSession, (error) => setFailed(error.message));
  }, []);
  // A page can find out later that the code was changed, and say so here.
  useEffect(() => {
    if (signedOut) setSession({ configured: true, signedIn: false });
  }, [signedOut]);

  if (failed) return <p>{failed}</p>;
  if (!session) return <p>Loading...</p>;
  if (!session.configured)
    return (
      <p className={styles.narrow}>
        The games aren&apos;t switched on yet. Set <code>GAMES_FAMILY_CODE</code> as a secret in the site&apos;s Cloudflare
        settings, to a code only your family knows, then deploy again.
      </p>
    );
  if (!session.signedIn) return <FamilyCode onDone={() => setSession({ configured: true, signedIn: true })} />;
  return <>{children}</>;
}
