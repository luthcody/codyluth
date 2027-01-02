'use client';

import React, { Fragment, useCallback, useEffect, useState } from 'react';
import { ALL_GAMES } from '../../../lib/games/live';
import { LOCKED_EVENT, api } from '../guess-who/api';
import FamilyCode from '../guess-who/family-code';
import { Group, GroupContext } from './group';
import { listen } from './live';
import { Locked } from './locked';

/**
 * Keeps a page for the people who were let in, and tells it which group they're in. While the games are off, or this device hasn't scanned a QR
 * code since they were turned on, it shows the locked page instead of its children.
 */
export function FamilyGate({
  children,
  heading,
  notice,
  onSignedIn,
}: {
  children: React.ReactNode;
  /** The page's title, which can have the group's name in it. Null while there isn't a group. */
  heading?: (group: Group | null) => React.ReactNode;
  /** Something to say above the locked page, such as why a QR code didn't work. */
  notice?: string;
  /** Called once the old family code has been typed, so whatever was refused can be asked for again. */
  onSignedIn?: () => void;
}) {
  const [session, setSession] = useState<{ signedIn: boolean; typed: boolean; group: Group | null } | null>(null);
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
  const groupId = session?.group?.id;
  useEffect(() => {
    if (!groupId) return;
    const onVisible = () => {
      if (!document.hidden) look();
    };
    const unlisten = listen(ALL_GAMES, { news: () => undefined, status: () => undefined });
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unlisten();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [groupId, look]);

  const title = heading?.(session?.group ?? null);
  if (session?.group)
    return (
      <GroupContext.Provider value={session.group}>
        {title}
        {/* A phone that has moved to another group starts the page afresh. */}
        <Fragment key={groupId}>{children}</Fragment>
      </GroupContext.Provider>
    );
  if (!session)
    return (
      <>
        {title}
        <p>{failed || 'Loading...'}</p>
      </>
    );
  return (
    <>
      {title}
      <Locked notice={notice}>
        {session.typed && (
          <FamilyCode
            onDone={() => {
              look().then(() => onSignedIn?.());
            }}
          />
        )}
      </Locked>
    </>
  );
}
