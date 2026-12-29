'use client';

import React, { FormEvent, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Person } from '../../../lib/games/types';
import styles from '../games.module.scss';
import { api, sendJson, showError } from './api';
import { Hero, Title } from './hero';
import Photos from './photos';
import Room from './room';

const PATH = '/games/guess-who';

export default function GuessWho() {
  const router = useRouter();
  const params = useSearchParams();
  const roomCode = params?.get('room')?.toUpperCase();
  const showPhotos = params?.get('view') === 'photos';
  const [session, setSession] = useState<{ configured: boolean; signedIn: boolean } | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    api('/session').then(setSession, (error) => setFailed(error.message));
  }, []);

  const lockOut = () => setSession({ configured: true, signedIn: false });

  let content: React.ReactNode;
  if (failed) content = <p>{failed}</p>;
  else if (!session) content = <p>Loading...</p>;
  else if (!session.configured)
    content = (
      <p className={styles.narrow}>
        This game isn&apos;t switched on yet. Set <code>GAMES_FAMILY_CODE</code> as a secret in the site&apos;s Cloudflare
        settings, to a code only your family knows, then deploy again.
      </p>
    );
  else if (!session.signedIn) content = <FamilyCode onDone={() => setSession({ configured: true, signedIn: true })} />;
  else if (showPhotos) content = <Photos onDone={() => router.push(PATH)} />;
  else if (roomCode) content = <Room key={roomCode} code={roomCode} onExit={() => router.push(PATH)} onSignedOut={lockOut} />;
  else
    content = (
      <Welcome
        onRoom={(code) => router.push(`${PATH}?room=${encodeURIComponent(code)}`)}
        onPhotos={() => router.push(`${PATH}?view=photos`)}
      />
    );

  return (
    <div className={styles.page}>
      {session?.signedIn && (roomCode || showPhotos) ? (
        <h1 className={styles.smallTitle}>Family Guess Who</h1>
      ) : (
        <Title text="Family Guess Who" />
      )}
      {content}
    </div>
  );
}

function FamilyCode({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/session', sendJson('POST', { code }));
      onDone();
    } catch (problem: any) {
      setError(problem.message);
      setBusy(false);
    }
  };

  return (
    <>
      <Hero />
      <form className={styles.narrow} onSubmit={submit}>
        <label htmlFor="family-code">Enter the family code to see everyone&apos;s photos</label>
        <div className={styles.inline}>
          <input
            id="family-code"
            className={styles.input}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <button className={styles.primary} disabled={busy || !code.trim()}>
            Come in
          </button>
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <p className={styles.hint}>You only need to do this once on each device.</p>
      </form>
    </>
  );
}

function Welcome({ onRoom, onPhotos }: { onRoom: (code: string) => void; onPhotos: () => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/people').then((result) => setPeople(result.people), showError);
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      onRoom((await api('/guess-who', { method: 'POST' })).code);
    } catch (error) {
      showError(error);
      setBusy(false);
    }
  };

  return (
    <>
      <Hero people={people || []} />
      <div className={styles.welcome}>
        <section>
          <h2>Start a game</h2>
          <p>You&apos;ll get a four-letter code for everyone else to join with.</p>
          <button className={styles.primary} onClick={create} disabled={busy}>
            New game
          </button>
        </section>
        <section>
          <h2>Join a game</h2>
          <form
            className={styles.inline}
            onSubmit={(event) => {
              event.preventDefault();
              onRoom(code);
            }}
          >
            <input
              className={`${styles.input} ${styles.codeInput}`}
              aria-label="Game code"
              placeholder="Code"
              value={code}
              maxLength={4}
              autoComplete="off"
              onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            />
            <button className={styles.primary} disabled={code.length !== 4}>
              Join
            </button>
          </form>
        </section>
        <section>
          <h2>Family photos</h2>
          <p>{people ? `${people.length} of 24 added.` : 'Loading...'}</p>
          <button className={styles.secondary} onClick={onPhotos}>
            {people?.length ? 'Edit photos' : 'Add photos'}
          </button>
        </section>
      </div>
    </>
  );
}
