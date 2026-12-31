'use client';

import React, { useState } from 'react';
import { SECOND_CHOICES, Settings, TARGET_CHOICES, WRITE_IN_CHOICES } from '../../../lib/games/blanks/types';
import { SettingsProps } from '../kit';
import styles from './blanks.module.scss';
import { cx } from './parts';

/** The lobby options. Everyone sees them; only the game master can change them. */
export default function BlanksSettings({ settings, set }: SettingsProps<Settings>) {
  const [asking, setAsking] = useState(false);
  const adult = settings.rating === 'adult';
  const row = <T extends number | boolean | string>(label: string, options: T[], value: T, text: (option: T) => string, change: (option: T) => void) => (
    <div className={styles.option} role="radiogroup" aria-label={label}>
      <span>{label}</span>
      <div>
        {options.map((option) => (
          <button key={String(option)} type="button" role="radio" aria-checked={value === option} className={cx(value === option && styles.chosen)} disabled={!set} onClick={() => change(option)}>
            {text(option)}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className={styles.options} data-rating={settings.rating}>
      <div className={styles.decks} role="radiogroup" aria-label="Which cards">
        <button
          type="button"
          role="radio"
          aria-checked={!adult}
          className={cx(styles.deck, !adult && styles.chosen)}
          disabled={!set}
          onClick={() => {
            setAsking(false);
            set?.({ ...settings, rating: 'g' });
          }}
        >
          <b>G</b>
          <strong>Everyone</strong>
          <small>Silly, never rude</small>
        </button>
        <button type="button" role="radio" aria-checked={adult} data-rating="adult" className={cx(styles.deck, adult && styles.chosen)} disabled={!set} onClick={() => !adult && setAsking(true)}>
          <b>18+</b>
          <strong>Adults only</strong>
          <small>Sex, swearing, booze</small>
        </button>
      </div>
      {asking && !adult && (
        <div className={styles.ask} role="alert">
          <p>Is everyone playing or watching the TV an adult?</p>
          <button
            type="button"
            className={styles.go}
            onClick={() => {
              setAsking(false);
              set?.({ ...settings, rating: 'adult' });
            }}
          >
            Yes, all adults
          </button>
          <button type="button" className={styles.link} onClick={() => setAsking(false)}>
            Keep it G
          </button>
        </div>
      )}
      {row('Points to win', TARGET_CHOICES, settings.target, String, (target) => set?.({ ...settings, target }))}
      {row('Time to pick a card', SECOND_CHOICES, settings.seconds, (n) => `${n} s`, (seconds) => set?.({ ...settings, seconds }))}
      {row('Write your own answer', WRITE_IN_CHOICES, settings.writeIns, (when) => ({ once: 'Once a game', random: 'Random', every: 'Every round' })[when], (writeIns) => set?.({ ...settings, writeIns }))}
      {row('Replace all your cards', [false, true], settings.swaps ?? false, (on) => (on ? 'Once a game' : 'Off'), (swaps) => set?.({ ...settings, swaps }))}
      <p className={styles.note}>
        A card comes up with something missing. Everyone fills it in from their hand, and a judge, who changes every round, picks the best. Three or more can play, and sharing a phone is fine.
      </p>
    </div>
  );
}
