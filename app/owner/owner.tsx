'use client';

import React, { useEffect, useState } from 'react';
import { ClerkProvider, useAuth } from '@clerk/react';
import games from '../games/games.module.scss';
import Panel from './panel';
import SignIn from './sign-in';

const SLOW_MS = 12 * 1000;

/** The owner's page: sign in, then turn the games on and off. Only this page loads anything from Clerk. */
export default function Owner({ publishableKey }: { publishableKey: string }) {
  if (!publishableKey)
    return (
      <div className={games.page}>
        <h1 className={games.title}>Owner</h1>
        <p>Signing in isn&apos;t set up here.</p>
      </div>
    );
  return (
    <ClerkProvider publishableKey={publishableKey} prefetchUI={false} telemetry={false}>
      <div className={games.page}>
        <Door />
      </div>
    </ClerkProvider>
  );
}

function Door() {
  const { isLoaded, isSignedIn } = useAuth();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (isLoaded) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  if (!isLoaded) return <p role="status">{slow ? "Can't reach the sign-in service. Check your connection and reload the page." : 'Loading...'}</p>;
  return isSignedIn ? <Panel /> : <SignIn />;
}
