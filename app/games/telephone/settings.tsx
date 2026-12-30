'use client';

import React from 'react';
import styles from './telephone.module.scss';
import { SettingsProps } from '../kit/types';
import { SECOND_OPTIONS, STEP_OPTIONS, Settings } from '../../../lib/games/telephone/types';

const LENGTHS: Record<number, string> = { 3: 'Short', 5: 'Medium', 7: 'Long' };

/** The lobby options. Everyone sees them; only the game master can change them. */
export default function TelephoneSettings({ settings, set }: SettingsProps<Settings>) {
  const row = (label: string, options: [number, string][], value: number, change: (value: number) => void) => (
    <div className={styles.option} role="radiogroup" aria-label={label}>
      <span>{label}</span>
      <div>
        {options.map(([option, text]) => (
          <button key={option} type="button" role="radio" aria-checked={value === option} className={value === option ? styles.chosen : undefined} disabled={!set} onClick={() => change(option)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className={styles.options}>
      {row('Time for each step', SECOND_OPTIONS.map((n) => [n, `${n} s`]), settings.seconds, (seconds) => set?.({ ...settings, seconds }))}
      {row('How far it travels', STEP_OPTIONS.map((n) => [n, LENGTHS[n]]), settings.steps, (steps) => set?.({ ...settings, steps }))}
      <p className={styles.optionNote}>
        Everyone writes something, then it is passed along: draw it, guess the drawing, draw the guess. Up to {settings.steps} steps, fewer with few players. Sharing a phone is fine: each person’s time starts when they take it. Three or more can play.
      </p>
    </div>
  );
}
