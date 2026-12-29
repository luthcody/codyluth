import React, { FormEvent, useState } from 'react';
import styles from '../games.module.scss';
import { api, sendJson } from './api';
import { Hero } from './hero';

export default function FamilyCode({ onDone }: { onDone: () => void }) {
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
