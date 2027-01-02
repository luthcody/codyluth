'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, sendJson } from '../games/guess-who/api';
import { Padlock, lockedGames } from '../games/kit/locked';
import { Qr } from '../games/kit/qr';
import styles from './tv.module.scss';

const ASK_EVERY_MS = 3000;

type TvLink = { id: string; secret: string };

/** What a TV shows until it's let in. Anyone can see it, so it shows the games and nothing of the family's. */
export default function Locked({ onDone, onCancel }: { onDone: () => void; /** Given when the TV is already in a group, and is only changing to another. */ onCancel?: () => void }) {
  const [link, setLink] = useState<TvLink | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  // Only once somebody asks for a code, so a locked TV that was left on costs nothing.
  const connect = async () => {
    setBusy(true);
    setProblem('');
    try {
      setLink(await api('/session/tv', sendJson('POST', {})));
    } catch (error: any) {
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!link) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const { signedIn } = await api('/session/tv', sendJson('POST', link));
        if (stopped) return;
        if (signedIn) return onDone();
      } catch (error: any) {
        if (stopped) return;
        if (error.status === 404) {
          setLink(null);
          return setProblem(error.message);
        }
      }
      timer = setTimeout(ask, ASK_EVERY_MS);
    };
    timer = setTimeout(ask, ASK_EVERY_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `onDone` is made anew on each render
  }, [link]);

  return (
    <div className={styles.locked}>
      <div className={styles.lockedHead}>
        <Padlock className={styles.lockedLock} />
        <div>
          <h1>{onCancel ? 'Change group' : 'Invite only'}</h1>
          <p>
            {onCancel
              ? 'Connect this TV again, and pick the group it should show on your phone.'
              : 'These games are just for family and friends. They unlock for special, invite-only events, and lock up again when the fun is over.'}
          </p>
        </div>
      </div>
      <ul className={styles.lockedGames}>
        {lockedGames.map((card, i) => (
          <li key={card.kind} style={{ '--game': card.accent, '--i': i } as React.CSSProperties}>
            <span aria-hidden="true">{card.Art && <card.Art />}</span>
            <strong>{card.name}</strong>
          </li>
        ))}
      </ul>
      <div className={styles.connect}>
        {link ? (
          <>
            <Qr value={`${window.location.origin}/settings/games?tv=${link.id}`} className={styles.qr} />
            <p>
              <strong>Cody, scan this with your phone</strong>
              <br />
              Say yes there, and the TV unlocks by itself.
            </p>
          </>
        ) : (
          <>
            <button onClick={connect} disabled={busy}>
              Connect this TV
            </button>
            <p role="status">{problem || 'Only the owner can connect a TV.'}</p>
            {onCancel ? <button onClick={onCancel}>Back</button> : <Link href="/games">Games page</Link>}
          </>
        )}
      </div>
    </div>
  );
}
