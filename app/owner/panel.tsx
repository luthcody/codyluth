'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import type { OwnerView } from '../../lib/games/sessions';
import games from '../games/games.module.scss';
import { api, sendJson } from '../games/guess-who/api';
import { confetti } from '../games/guess-who/effects';
import GroupCard, { NameForm } from './group-card';
import Stats from './stats';
import styles from './owner.module.scss';

/** Sends something to the owner's API. False if it was refused, and then the page says why. */
export type Ask = (body?: Record<string, unknown>) => Promise<boolean>;

/** Turns each group's games on and off, shows the QR codes that let people in, and lets TVs in. */
export default function Panel() {
  const { getToken, signOut } = useAuth();
  const [view, setView] = useState<OwnerView | null>(null);
  const [problem, setProblem] = useState('');
  const [notOwner, setNotOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [stats, setStats] = useState(false);
  // The QR code on a locked TV leads here with ?tv=, and then this page asks which group to let it in to.
  const [tv, setTv] = useState(() => new URLSearchParams(window.location.search).get('tv'));
  const [tvDone, setTvDone] = useState('');

  const ask: Ask = useCallback(
    async (body) => {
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

  const during = async (work: () => Promise<boolean>) => {
    setBusy(true);
    const done = await work();
    setBusy(false);
    return done;
  };
  const act: Ask = (body) => during(() => ask(body));
  const forgetTv = () => {
    window.history.replaceState(null, '', window.location.pathname);
    setTv(null);
  };
  const letTvIn = ({ id, name, on }: OwnerView['groups'][number]) =>
    during(async () => {
      if (!on && !(await ask({ type: 'on', group: id }))) return false;
      if (!(await ask({ type: 'tv', id: tv, group: id }))) return false;
      forgetTv();
      setTvDone(name);
      return true;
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
          <h2>Which group is this TV for?</h2>
          <p>It will show that group&apos;s games, and the QR code for everyone else. Only let in a TV that&apos;s in front of you.</p>
          <div className={games.inline}>
            {view.groups.map((group) => (
              <button key={group.id} className={games.primary} onClick={() => letTvIn(group)} disabled={busy}>
                {group.on ? group.name : `${group.name} (turns it on)`}
              </button>
            ))}
            <button className={games.secondary} onClick={forgetTv} disabled={busy}>
              None
            </button>
          </div>
        </section>
      )}
      {tvDone && (
        <p className={styles.done} role="status">
          The TV is opening {tvDone} now.
        </p>
      )}
      {problem && (
        <p className={games.error} role="alert">
          {problem}
        </p>
      )}

      <h1 className={games.title}>Your groups</h1>
      <p className={styles.lead}>
        Each group has its own photos, leaderboards, drawings and games, and can&apos;t see the others. Turn them on and off whenever you like, one or several at a time.
        {view.oldCode && ' Until you turn a group on for the first time, people can still get in with the old family code.'}
      </p>

      {view.groups.map((group) => (
        <GroupCard
          key={group.id}
          group={group}
          busy={busy}
          others={view.groups.length > 1}
          ask={async (body) => {
            const done = await act({ ...body, group: group.id });
            if (done && body?.type === 'on') confetti(['--accent', '--hot', '--team-blue']);
            return done;
          }}
          names={Object.fromEntries(view.groups.map(({ id, name }) => [id, name]))}
        />
      ))}

      {adding ? (
        <NameForm
          label="What's the new group called?"
          save="Add group"
          busy={busy}
          onSave={async (name) => {
            if (await act({ type: 'add', name })) setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button className={games.secondary} onClick={() => setAdding(true)}>
          Add a group
        </button>
      )}

      <section className={styles.how}>
        <h2>How much do we play?</h2>
        {stats ? (
          <Stats groups={view.groups} />
        ) : (
          <button className={games.secondary} onClick={() => setStats(true)}>
            Show the stats
          </button>
        )}
      </section>

      <section className={styles.how}>
        <h2>Connect a TV</h2>
        <p>
          Open <strong>{window.location.host.replace(/^www\./, '')}/tv</strong> on it, choose <strong>Connect this TV</strong>, and scan its code with this phone. To move a TV to another group, choose{' '}
          <strong>Change group</strong> on it.
        </p>
      </section>
      {leave}
    </div>
  );
}
