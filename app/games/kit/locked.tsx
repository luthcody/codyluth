'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { burst } from '../guess-who/effects';
import { cards } from '../registry';
import styles from './locked.module.scss';

export const lockedGames = cards.filter((card) => card.kind !== 'demo');

/** A padlock. Its shackle hops when `styles.rattle` is on something around it. */
export function Padlock({ className = '' }: { className?: string }) {
  return (
    <svg className={`${styles.padlock} ${className}`} viewBox="0 0 48 56" aria-hidden="true">
      <path className={styles.shackle} d="M12 28 V17 a12 12 0 0 1 24 0 V28" fill="none" strokeWidth="6" strokeLinecap="round" />
      <rect x="4" y="25" width="40" height="29" rx="9" />
      <circle className={styles.hole} cx="24" cy="37" r="4.5" />
      <rect className={styles.hole} x="22" y="38" width="4" height="9" rx="2" />
    </svg>
  );
}

/**
 * What everyone sees while the games are locked: what there is to play, and why it's closed.
 * It's public, so it never shows a photo, a name, a drawing or a score.
 */
export function Locked({ notice, children }: { notice?: string; children?: React.ReactNode }) {
  const [tried, setTried] = useState({ kind: '', times: 0 });

  return (
    <section className={styles.locked}>
      <div className={styles.head}>
        <Padlock className={styles.big} />
        <div>
          <h2 className={styles.headline}>Invite only</h2>
          <p>
            These games are just for family and friends. They unlock for special, invite-only events, and lock up again when the fun is over.
          </p>
          <p className={styles.how}>
            {notice && <strong role="alert">{notice} </strong>}
            Here for one? Scan the QR code on the TV, or open the link you were sent.
          </p>
        </div>
      </div>
      {children}
      <h3 className={styles.sub}>Behind the lock</h3>
      <ul className={styles.games}>
        {lockedGames.map((card, i) => (
          <li key={card.kind} style={{ '--game': card.accent, '--i': i } as React.CSSProperties}>
            <button
              type="button"
              aria-label={`${card.name}, locked. ${card.blurb}`}
              onClick={(event) => {
                setTried({ kind: card.kind, times: tried.times + 1 });
                const lock = event.currentTarget.querySelector('svg:last-of-type')?.getBoundingClientRect();
                if (lock) burst(lock.left + lock.width / 2, lock.top + lock.height / 2, ['--accent', '--hot'], 8, 160);
              }}
            >
              <span className={styles.art} aria-hidden="true">
                {card.Art && <card.Art />}
                {/* A new key each time, so the lock rattles on every tap. */}
                <span key={tried.kind === card.kind ? tried.times : 0} className={`${styles.badge} ${tried.kind === card.kind ? styles.rattle : ''}`}>
                  <Padlock />
                </span>
              </span>
              <strong>{card.name}</strong>
              <small>{card.blurb}</small>
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.owner}>
        <Link href="/owner">Owner sign-in</Link>
      </p>
    </section>
  );
}
