import React from 'react';
import styles from './show.module.scss';

const SKIN = ['#f6cfae', '#e3a877', '#b97a4c', '#7d4d2f', '#fbdcc4'];
const HAIR = ['#2b1d16', '#8a4b22', '#e0a62e', '#c9c6c1', '#b5402a', '#3b3a4a'];

/** A made-up cartoon face. Each number always gives the same character. */
export default function Toon({ seed }: { seed: number }) {
  const skin = SKIN[(seed * 3 + 1) % SKIN.length];
  const hair = HAIR[(seed * 5 + 2) % HAIR.length];
  const style = seed % 5;
  const extra = (seed * 7) % 6;
  return (
    <svg viewBox="0 0 100 100" className={styles.toon} aria-hidden="true">
      {style === 1 && <path d="M18 50q0-38 32-38t32 38v38H18z" fill={hair} />}
      {style === 3 && (
        <g fill={hair}>
          <circle cx="22" cy="34" r="14" />
          <circle cx="78" cy="34" r="14" />
        </g>
      )}
      <path d="M16 104q0-24 34-24t34 24z" fill={seed % 2 ? 'var(--accent)' : 'var(--hot)'} />
      <rect x="42" y="68" width="16" height="18" rx="8" fill={skin} />
      <ellipse cx="50" cy="50" rx="26" ry="29" fill={skin} />
      {style === 0 && <path d="M23 46q-2-30 27-30t27 30q-8-16-27-16T23 46z" fill={hair} />}
      {style === 1 && <path d="M24 44q4-26 26-26t26 26q-20-2-28-14-6 12-24 14z" fill={hair} />}
      {style === 2 && <path d="M24 42l2-22 9 9 7-13 8 12 9-12 6 13 9-8 2 21q-12-11-26-11T24 42z" fill={hair} />}
      {style === 3 && <path d="M24 42q2-24 26-24t26 24q-14-10-26-10T24 42z" fill={hair} />}
      {style === 4 && (
        <g fill="var(--accent)">
          <path d="M25 36q0-24 25-24t25 24z" />
          <rect x="16" y="33" width="68" height="7" rx="3.5" />
        </g>
      )}
      <g fill="#17152a" className={styles.eyes}>
        <circle cx="40" cy="49" r="3.4" />
        <circle cx="60" cy="49" r="3.4" />
      </g>
      {extra < 2 && (
        <g fill="none" stroke="#17152a" strokeWidth="2.6">
          <circle cx="40" cy="49" r="8.5" />
          <circle cx="60" cy="49" r="8.5" />
          <path d="M48.5 49h3" />
        </g>
      )}
      {extra === 3 ? (
        <path d="M34 62q8-7 16-1 8-6 16 1-8 6-16 2-8 4-16-2z" fill={hair} />
      ) : extra === 5 ? (
        <ellipse cx="50" cy="65" rx="6" ry="5" fill="#17152a" />
      ) : (
        <path d="M40 62q10 10 20 0" fill="none" stroke="#17152a" strokeWidth="3" strokeLinecap="round" />
      )}
    </svg>
  );
}
