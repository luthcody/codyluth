'use client';

import React from 'react';
import { BingoSettings, SPEEDS } from '../../../lib/games/bingo';
import { SettingsProps } from '../kit';
import styles from './bingo.module.scss';

const SPEED_NAMES = ['Quick', 'Steady', 'Easy going'];

/** The game master's choices in the lobby. Everyone else sees them but can't change them. */
export default function Settings({ settings, set }: SettingsProps<BingoSettings>) {
  const choice = <K extends keyof BingoSettings>(name: K, value: BingoSettings[K], label: string) => (
    <button
      key={String(value)}
      type="button"
      aria-pressed={settings[name] === value}
      disabled={!set}
      onClick={() => set?.({ ...settings, [name]: value })}
    >
      {label}
    </button>
  );

  return (
    <div className={styles.options}>
      <fieldset>
        <legend>Play for</legend>
        <div className={styles.choices}>
          {choice('goal', 'both', 'A line, then the whole card')}
          {choice('goal', 'line', 'A line')}
          {choice('goal', 'full', 'The whole card')}
        </div>
      </fieldset>

      <fieldset>
        <legend>A new face every</legend>
        <div className={styles.choices}>
          {SPEEDS.map((speed, i) => choice('speed', speed, `${SPEED_NAMES[i]} (${speed / 1000}s)`))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Card size</legend>
        <div className={styles.choices}>
          {choice('size', 'auto', 'Biggest that fits')}
          {choice('size', 3, '3 by 3')}
          {choice('size', 4, '4 by 4')}
          {choice('size', 5, '5 by 5')}
        </div>
        <small>4 by 4 needs 20 family photos and 5 by 5 needs 30. With fewer, cards are the biggest size that fits.</small>
      </fieldset>

      <fieldset>
        <legend>Catch-up stamps</legend>
        <div className={styles.choices}>
          {choice('assist', true, 'On')}
          {choice('assist', false, 'Off')}
        </div>
        <small>On: a face you miss is stamped for you when the next one is called. Good for little ones.</small>
      </fieldset>
    </div>
  );
}
