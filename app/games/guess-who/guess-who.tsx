'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BOARD_SIZE, Person } from '../../../lib/games/types';
import styles from '../games.module.scss';
import { api, sendJson, showError } from './api';
import { FamilyGate } from '../kit/gate';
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

  return (
    <div className={styles.page}>
      {roomCode ? <h1 className={styles.smallTitle}>Family Guess Who</h1> : <Title text="Family Guess Who" />}
      <FamilyGate>
        {roomCode ? (
          <WhoGate>
            <Room key={roomCode} code={roomCode} onExit={() => router.push(PATH)} />
          </WhoGate>
        ) : (
          <Welcome onRoom={(code) => router.push(`${PATH}?room=${encodeURIComponent(code)}`)} />
        )}
      </FamilyGate>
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
