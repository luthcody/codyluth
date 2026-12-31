'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from '../games.module.scss';
import { api, sendJson } from '../guess-who/api';
import { FamilyGate } from '../kit/gate';
import { roomPath } from '../kit/use-game';

/**
 * Where the QR codes on the TV lead: /games/join#CODE.PASS. The pass signs this phone in,
 * then it goes straight into the game, so there's nothing to type.
 * An invite link is the same address. An old one leads to the locked page.
 */
export default function Join() {
  const router = useRouter();
  const [locked, setLocked] = useState(false);
  const [problem, setProblem] = useState('');
  const [room, setRoom] = useState('');

  useEffect(() => {
    const [code = '', pass = ''] = window.location.hash.slice(1).split('.');
    const wanted = code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    setRoom(wanted);
    // Take the pass out of the address bar and the phone's history.
    window.history.replaceState(null, '', window.location.pathname);

    const enter = async () => {
      if (!wanted) return router.replace('/games');
      const { kind } = await api(`/play?room=${wanted}`);
      if (kind) router.replace(roomPath(kind, wanted));
      else setProblem('That game has finished. Start a new one, or scan the TV again.');
    };

    (async () => {
      try {
        if (pass) await api('/session', sendJson('POST', { pass, room: wanted }));
        await enter();
      } catch (error: any) {
        if (error.status === 401) setLocked(true);
        else setProblem(error.message);
      }
    })();
  }, [router]);

  if (problem)
    return (
      <div className={`${styles.page} ${styles.narrow}`}>
        <p>{problem}</p>
        <button className={styles.primary} onClick={() => router.replace('/games')}>
          See the games
        </button>
      </div>
    );
  if (locked)
    return (
      <div className={styles.page}>
        <FamilyGate notice="That invite doesn't work any more.">
          <Arrived room={room} />
        </FamilyGate>
      </div>
    );
  return <p>Joining...</p>;
}

/** Shown if this phone was let in already, or once the old family code is typed: carries on to the game. */
function Arrived({ room }: { room: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!room) return router.replace('/games');
    api(`/play?room=${room}`).then(
      ({ kind }) => router.replace(kind ? roomPath(kind, room) : '/games'),
      () => router.replace('/games'),
    );
  }, [room, router]);
  return <p>Joining...</p>;
}
