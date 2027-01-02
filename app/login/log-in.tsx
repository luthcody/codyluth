'use client';

import React, { FormEvent, useRef, useState } from 'react';
import { useSignIn } from '@clerk/react';
import games from '../games/games.module.scss';
import { Padlock } from '../games/kit/locked';
import styles from './login.module.scss';

const DIGITS = 6;

/** Clerk's errors come with a sentence meant for people. */
const say = (error: any): string => error?.errors?.[0]?.longMessage || error?.longMessage || error?.message || 'Something went wrong. Try again.';

/** Our own login form: an email address, then the code that was sent to it. There is no way to register. */
export default function LogIn() {
  const { signIn } = useSignIn();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  const attempt = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setProblem('');
    try {
      const wrong = await work();
      if (wrong) setProblem(wrong);
    } catch (error) {
      setProblem(say(error));
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    attempt(async () => {
      const { error } = await signIn.emailCode.sendCode({ emailAddress: email.trim() });
      if (error) return say(error);
      setCode('');
      setSent(true);
    });

  const check = (digits: string) =>
    attempt(async () => {
      const { error } = await signIn.emailCode.verifyCode({ code: digits });
      if (error || signIn.status !== 'complete') {
        setCode('');
        field.current?.focus();
        return error ? say(error) : "That didn't finish logging you in. Send a new code and try again.";
      }
      const { error: last } = await signIn.finalize();
      if (last) return say(last);
    });

  return (
    <div className={styles.door}>
      <Padlock className={`${styles.lock} ${busy ? styles.busy : ''}`} />
      <h1 className={games.title}>{sent ? 'Check your email' : 'Log in'}</h1>
      {sent ? (
        <form onSubmit={(event) => event.preventDefault()}>
          <label htmlFor="code">Type the {DIGITS} digits I just sent you.</label>
          <div className={styles.code}>
            <input
              ref={field}
              id="code"
              value={code}
              disabled={busy}
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, '').slice(0, DIGITS);
                setCode(digits);
                if (digits.length === DIGITS) check(digits);
              }}
            />
            {Array.from({ length: DIGITS }, (_, i) => (
              <span key={i} className={i < code.length ? styles.filled : i === code.length ? styles.next : undefined} aria-hidden="true">
                {code[i]}
              </span>
            ))}
          </div>
          <div className={styles.after}>
            <button type="button" className={games.textButton} disabled={busy} onClick={send}>
              Send a new code
            </button>
            <button type="button" className={games.textButton} disabled={busy} onClick={() => setSent(false)}>
              Use another address
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            send();
          }}
        >
          <label htmlFor="email">Type your email address to get a login code.</label>
          <div className={games.inline}>
            <input id="email" type="email" className={games.input} value={email} autoComplete="email" onChange={(event) => setEmail(event.target.value)} />
            <button className={games.primary} disabled={busy || !email.includes('@')}>
              {busy ? 'Sending...' : 'Send my code'}
            </button>
          </div>
        </form>
      )}
      {problem && (
        <p className={games.error} role="alert">
          {problem}
        </p>
      )}
      <p className={games.hint}>Only people who were given access can log in. There&apos;s nothing to sign up for.</p>
      {/* Clerk puts its "are you human" check here, if it ever wants one. */}
      <div id="clerk-captcha" />
    </div>
  );
}
