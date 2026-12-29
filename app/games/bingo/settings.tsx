'use client';

import React from 'react';
import { BingoSettings, SPEEDS } from '../../../lib/games/bingo';
import { SettingsProps } from '../kit';
import styles from './bingo.module.scss';

const SPEED_NAMES = ['Quick', 'Steady', 'Easy going'];

/** The game master's choices in the lobby. Everyone else sees them but can't change them. */
export default function Settings({ settings, set }: SettingsProps<BingoSettings>) {
  function Choice<K extends keyof BingoSettings>({ name, value, children }: { name: K; value: BingoSettings[K]; children: React.ReactNode }) {
    return (
      <button type="button" aria-pressed={settings[name] === value} disabled={!set} onClick={() => set?.({ ...settings, [name]: value })}>
        {children}
      </button>
    );
  }

  return (
    <div className={styles.options}>
      <fieldset>
        <legend>Play for</legend>
        <div className={styles.choices}>
          <Choice name="goal" value="both">A line, then the whole card</Choice>
          <Choice name="goal" value="line">A line</Choice>
          <Choice name="goal" value="full">The whole card</Choice>
        </div>
      </fieldset>

      <fieldset>
        <legend>A new face every</legend>
        <div className={styles.choices}>
          {SPEEDS.map((speed, i) => (
            <Choice key={speed} name="speed" value={speed}>
              {SPEED_NAMES[i]} ({speed / 1000}s)
            </Choice>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Card size</legend>
        <div className={styles.choices}>
          <Choice name="size" value="auto">Biggest that fits</Choice>
          <Choice name="size" value={3}>3 by 3</Choice>
          <Choice name="size" value={4}>4 by 4</Choice>
          <Choice name="size" value={5}>5 by 5</Choice>
        </div>
        <small>4 by 4 needs 20 family photos and 5 by 5 needs 30. With fewer, cards are the biggest size that fits.</small>
      </fieldset>

      <fieldset>
        <legend>Catch-up stamps</legend>
        <div className={styles.choices}>
          <Choice name="assist" value={true}>On</Choice>
          <Choice name="assist" value={false}>Off</Choice>
        </div>
        <small>On: a face you miss is stamped for you when the next one is called. Good for little ones.</small>
      </fieldset>
    </div>
  );
}
