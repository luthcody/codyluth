import React from 'react';
import { Person } from '../../../lib/games/types';
import { Face } from '../kit';
import styles from './parts.module.scss';

const join = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

/** A round portrait. Everything in this game that shows a person uses one. */
export function Medal({ person, className, children }: { person: Person; className?: string; children?: React.ReactNode }) {
  return (
    <span className={join(styles.medal, className)}>
      <span className={styles.portrait}>
        <Face person={person} />
      </span>
      {children}
    </span>
  );
}

export function Crown({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 70" className={join(styles.crown, className)} aria-hidden="true">
      <path d="M8 62 2 18l26 20L50 4l22 34 26-20-6 44z" />
      <circle cx="2" cy="16" r="6" />
      <circle cx="50" cy="6" r="6" />
      <circle cx="98" cy="16" r="6" />
    </svg>
  );
}

/** A line arriving a word at a time, a question unless `end` says otherwise. Change `text` and it plays again. */
export function Words({ text, className, end = '?' }: { text: string; className?: string; end?: string }) {
  return (
    <span key={text} className={join(styles.words, className)} aria-label={`${text}${end}`}>
      {`${text}${end}`.split(' ').map((word, i) => (
        <span key={i} aria-hidden="true" style={{ '--i': i } as React.CSSProperties}>
          {word}
        </span>
      ))}
    </span>
  );
}

/** A clock face that empties as time runs out. */
export function Ring({ fraction, children, className, urgent }: { fraction: number; children?: React.ReactNode; className?: string; urgent?: boolean }) {
  const length = 2 * Math.PI * 46;
  return (
    <span className={join(styles.ring, urgent && styles.urgent, className)}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className={styles.track} cx="50" cy="50" r="46" />
        <circle
          className={styles.sweep}
          cx="50"
          cy="50"
          r="46"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - Math.max(0, Math.min(1, fraction)))}
        />
      </svg>
      <span className={styles.ringInside}>{children}</span>
    </span>
  );
}

/** The first letter of a name, for a vote that shows who cast it. */
export const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() || '?';

export { join };
