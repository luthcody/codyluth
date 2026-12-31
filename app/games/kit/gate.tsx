'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ALL_GAMES } from '../../../lib/games/live';
import { LOCKED_EVENT, api } from '../guess-who/api';
import FamilyCode from '../guess-who/family-code';
import { listen } from './live';
import { Locked } from './locked';

/**
 * Keeps a page for the family only. While the games are off, or this device hasn't scanned a QR
 * code since they were turned on, it shows the locked page instead of its children.
 */
export function FamilyGate({
  children,
  notice,
  onSignedIn,
}: {
  children: React.ReactNode;
  /** Something to say above the locked page, such as why a QR code didn't work. */
  notice?: string;
  /** Called once the old family code has been typed, so whatever was refused can be asked for again. */
  onSignedIn?: () => void;
}) {
  const [session, setSession] = useState<{ signedIn: boolean; typed: boolean } | null>(null);
  const [failed, setFailed] = useState('');

  const look = useCallback(() => api('/session').then(setSession, (error) => setFailed(error.message)), []);
  useEffect(() => {
    look();
    // Any request can find out that the games were turned off.
    window.addEventListener(LOCKED_EVENT, look);
    return () => window.removeEventListener(LOCKED_EVENT, look);
  }, [look]);

  // A page that has nothing to ask for still has to close at once: the connection is cut when the
  // games are turned off, and a phone that slept through that looks when it's picked up.
  const signedIn = !!session?.signedIn;
  useEffect(() => {
    if (!signedIn) return;
    const onVisible = () => {
      if (!document.hidden) look();
    };
    const unlisten = listen(ALL_GAMES, { news: () => undefined, status: () => undefined });
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unlisten();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [signedIn, look]);

  if (session?.signedIn) return <>{children}</>;
  if (session)
    return (
      <Locked notice={notice}>
        {session.typed && (
          <FamilyCode
            onDone={() => {
              setSession({ signedIn: true, typed: true });
              onSignedIn?.();
            }}
          />
        )}
      </Locked>
    );
  return <p>{failed || 'Loading...'}</p>;
}
