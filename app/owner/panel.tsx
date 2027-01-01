'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@clerk/react';
import type { OwnerView } from '../../lib/games/sessions';
import games from '../games/games.module.scss';
import { api, sendJson } from '../games/guess-who/api';
import { confetti } from '../games/guess-who/effects';
import { Padlock } from '../games/kit/locked';
import { SendLink } from '../games/kit/invite';
import { ConfirmButton } from '../games/kit/master';
import { Qr, joinUrl } from '../games/kit/qr';
import styles from './owner.module.scss';

const day = (time: number) => new Date(time).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

/** Turns the games on and off, shows the QR code that lets people in, and lets TVs in. */
export default function Panel() {
  const { getToken, signOut } = useAuth();
  const [view, setView] = useState<OwnerView | null>(null);
  const [problem, setProblem] = useState('');
  const [notOwner, setNotOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  // The QR code on a locked TV leads here with ?tv=, and then this page asks whether to let it in.
  const [tv, setTv] = useState(() => new URLSearchParams(window.location.search).get('tv'));
  const [tvDone, setTvDone] = useState(false);

  const ask = useCallback(
    async (body?: Record<string, unknown>) => {
      setProblem('');
      try {
        const headers = { Authorization: `Bearer ${await getToken()}` };
        setView(await api('/owner', body ? sendJson('POST', body, headers) : { headers }));
        return true;
      } catch (error: any) {
        if (error.status === 403) setNotOwner(true);
        else setProblem(error.message);
        return false;
      }
    },
    [getToken],
  );

  useEffect(() => {
    const look = () => {
      if (!document.hidden) ask();
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [ask]);

  const during = async (work: () => Promise<unknown>) => {
    setBusy(true);
    await work();
    setBusy(false);
  };
  const turnOn = () => during(async () => (await ask({ type: 'on' })) && confetti(['--accent', '--hot', '--team-blue']));
  const turnOff = () => during(() => ask({ type: 'off' }));
  const forgetTv = () => {
    window.history.replaceState(null, '', window.location.pathname);
    setTv(null);
  };
  const letTvIn = () =>
    during(async () => {
      if (!view?.on && !(await ask({ type: 'on' }))) return;
      if (!(await ask({ type: 'tv', id: tv }))) return;
      forgetTv();
      setTvDone(true);
    });

  const leave = (
    <button className={games.textButton} onClick={() => signOut({ redirectUrl: '/owner' })}>
      Sign out
    </button>
  );

  if (notOwner)
    return (
      <>
        <p>This account doesn&apos;t own the site, so there&apos;s nothing to see here.</p>
        {leave}
      </>
    );
  if (!view) return <p role="status">{problem || 'Loading...'}</p>;

  return (
    <div className={styles.panel}>
      {tv && (
        <section className={styles.tv}>
          <h2>Let this TV in?</h2>
          <p>{view.on ? 'It will show the games, and the QR code for everyone else.' : 'This turns the games on too.'} Only say yes to a TV that&apos;s in front of you.</p>
          <div className={games.inline}>
            <button className={games.primary} onClick={letTvIn} disabled={busy}>
              {view.on ? 'Let it in' : 'Turn on and let it in'}
            </button>
            <button className={games.secondary} onClick={forgetTv} disabled={busy}>
              No
            </button>
          </div>
        </section>
      )}
      {tvDone && (
        <p className={styles.done} role="status">
          The TV is unlocking now.
        </p>
      )}
      {problem && (
        <p className={games.error} role="alert">
          {problem}
        </p>
      )}

      <header className={`${styles.state} ${view.on ? styles.on : ''}`}>
        <Padlock className={styles.stateLock} />
        <div>
          <h1 className={games.title}>{view.on ? 'Games are on' : 'Games are off'}</h1>
          <p>
            {view.on
              ? `Since ${day(view.since!)}. ${view.running === 1 ? 'One game is' : `${view.running || 'No'} games are`} being played.`
              : view.oldCode
                ? 'For now, people can still get in with the old family code.'
                : 'Nobody can get in until you turn them on.'}
          </p>
        </div>
      </header>

      {view.on ? (
        <>
          <section className={styles.invite}>
            <Qr value={joinUrl(null, view.pass!)} className={styles.qr} />
            <div>
              <h2>Scan to get in</h2>
              <p>
                The code and the link work until you turn the games off. The TV shows the code too. Anyone who has either one can get in, so only share them with family.
              </p>
              <div className={games.inline}>
                <SendLink url={joinUrl(null, view.pass!)} className={games.primary} />
                <Link className={games.secondary} href="/games">
                  Go to the games
                </Link>
              </div>
            </div>
          </section>
          <ConfirmButton
            className={games.secondary}
            disabled={busy}
            question={view.running ? 'People are playing. Lock them all out?' : 'Lock out every phone and TV?'}
            yes="Turn off"
            onConfirm={turnOff}
          >
            Turn the games off
          </ConfirmButton>
          <p className={games.hint}>Photos, drawings and leaderboards are kept. Next time, everyone scans a new code.</p>
        </>
      ) : (
        <>
          <button className={`${games.primary} ${styles.go}`} onClick={turnOn} disabled={busy}>
            {busy ? 'One moment...' : 'Turn the games on'}
          </button>
          <p className={games.hint}>
            {view.oldCode
              ? 'This makes a new secret QR code and ends the old family code for good, so everyone who is in now has to scan once.'
              : 'This makes a new secret QR code. Photos, drawings and leaderboards are all still there.'}
          </p>
        </>
      )}

      <section className={styles.how}>
        <h2>Connect a TV</h2>
        <p>
          Open <strong>{window.location.host.replace(/^www\./, '')}/tv</strong> on it, choose <strong>Connect this TV</strong>, and scan its code with this phone.
        </p>
      </section>
      {leave}
    </div>
  );
}
