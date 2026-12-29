'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BOARD_SIZE, Person } from '../../../lib/games/types';
import styles from '../games.module.scss';
import { api, sendJson, showError } from './api';
import FamilyCode from './family-code';
import { WhoGate } from '../kit/who';
import { Hero, Title } from './hero';
import Room from './room';

const PATH = '/games/guess-who';

export default function GuessWho() {
  const router = useRouter();
  const params = useSearchParams();
  const roomCode = params?.get('room')?.toUpperCase();
  const showPhotos = params?.get('view') === 'photos';

  // Where the photos were before every game shared them.
  useEffect(() => {
    if (showPhotos) router.replace('/games/photos');
  }, [showPhotos, router]);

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
  else if (roomCode)
    content = (
      <WhoGate>
        <Room key={roomCode} code={roomCode} onExit={() => router.push(PATH)} onSignedOut={lockOut} />
      </WhoGate>
    );
  else
    content = (
      <Welcome onRoom={(code) => router.push(`${PATH}?room=${encodeURIComponent(code)}`)} />
    );

  return (
    <div className={styles.page}>
      {session?.signedIn && roomCode ? (
        <h1 className={styles.smallTitle}>Family Guess Who</h1>
      ) : (
        <Title text="Family Guess Who" />
      )}
      {content}
    </div>
  );
}

function Welcome({ onRoom }: { onRoom: (code: string) => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/people').then((result) => setPeople(result.people), showError);
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      // Whoever starts the game is its game master. The token proves it's this device.
      const { code: made, token } = await api('/play', sendJson('POST', { kind: 'guess-who' }));
      localStorage.setItem(`guess-who:${made}`, token);
      onRoom(made);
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
          <p>
            {people ? `${people.length} in the pool.` : 'Loading...'}
            {people && people.length > BOARD_SIZE && ` Each game picks ${BOARD_SIZE} at random.`}
          </p>
          <Link className={styles.secondary} href="/games/photos">
            {people?.length ? 'Add or edit photos' : 'Add photos'}
          </Link>
        </section>
        <section>
          <h2>Show it on a TV</h2>
          <p>
            Open <strong>{window.location.host.replace(/^www\./, '')}/tv</strong> in the TV&apos;s browser. It finds your
            game by itself.
          </p>
          <Link className={styles.secondary} href="/tv">
            Use this screen
          </Link>
        </section>
      </div>
    </>
  );
}
