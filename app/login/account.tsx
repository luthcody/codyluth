'use client';

import React, { useEffect, useState } from 'react';
import { ClerkProvider, useAuth } from '@clerk/react';
import games from '../games/games.module.scss';
import LogIn from './log-in';
import { rememberLogin } from './remember';

const SLOW_MS = 12 * 1000;

/** Shows its children to someone who is logged in, and the login form to everyone else. Only pages with this load anything from Clerk. */
export default function Account({ publishableKey, children }: { publishableKey: string; children: React.ReactNode }) {
  if (!publishableKey)
    return (
      <div className={games.page}>
        <h1 className={games.title}>Log in</h1>
        <p>Logging in isn&apos;t set up here.</p>
      </div>
    );
  return (
    <ClerkProvider publishableKey={publishableKey} prefetchUI={false} telemetry={false}>
      <div className={games.page}>
        <Door>{children}</Door>
      </div>
    </ClerkProvider>
  );
}

function Door({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (isLoaded) return rememberLogin(!!isSignedIn);
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [isLoaded, isSignedIn]);

  if (!isLoaded) return <p role="status">{slow ? "Can't reach the login service. Check your connection and reload the page." : 'Loading...'}</p>;
  return isSignedIn ? children : <LogIn />;
}
