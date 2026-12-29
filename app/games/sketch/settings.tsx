'use client';

import React from 'react';
import styles from './sketch.module.scss';
import { SettingsProps } from '../kit/types';
import { SECOND_OPTIONS, Settings, TURN_OPTIONS } from '../../../lib/games/sketch/types';

const WORDS: [Settings['words'], string][] = [
  ['easy', 'Easy (little kids)'],
  ['mixed', 'A mix'],
  ['hard', 'Tricky'],
];

/** The lobby options. Everyone sees them; only the game master can change them. */
export default function SketchSettings({ settings, set }: SettingsProps<Settings>) {
  const row = <T extends string | number>(label: string, options: [T, string][], value: T, change: (value: T) => void) => (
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
      {row('Drawings per team', TURN_OPTIONS.map((n) => [n, String(n)]), settings.turns, (turns) => set?.({ ...settings, turns }))}
      {row('Time to draw', SECOND_OPTIONS.map((n) => [n, `${n} s`]), settings.seconds, (seconds) => set?.({ ...settings, seconds }))}
      {row('Words', WORDS, settings.words, (words) => set?.({ ...settings, words }))}
    </div>
  );
}
