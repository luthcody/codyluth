'use client';

import React from 'react';
import { FibsSettings } from '../../../lib/games/fibs/game';
import { SettingsProps } from '../kit';
import styles from './fibs.module.scss';

const CHOICES: { rounds: number | null; label: string; detail: string }[] = [
  { rounds: null, label: 'Everyone', detail: 'A round about each player' },
  { rounds: 5, label: 'Short', detail: 'Five rounds at most' },
  { rounds: 3, label: 'Quick', detail: 'Three rounds' },
];

/** The one choice to make in the lobby: how long to play. */
export default function Settings({ settings, set }: SettingsProps<FibsSettings>) {
  const current = settings?.rounds ?? null;
  return (
    <div className={styles.settings} role="radiogroup" aria-label="How long to play">
      {CHOICES.map((choice) => (
        <button
          key={choice.label}
          type="button"
          role="radio"
          aria-checked={current === choice.rounds}
          disabled={!set}
          className={current === choice.rounds ? styles.settingOn : undefined}
          onClick={() => set?.({ rounds: choice.rounds })}
        >
          <b>{choice.label}</b>
          <small>{choice.detail}</small>
        </button>
      ))}
    </div>
  );
}
