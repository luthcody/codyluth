'use client';

import React from 'react';
import { DEALT_LINEUP, MAX_LINEUP, MIN_LINEUP, ROUND_CHOICES, SECOND_CHOICES, Settings } from '../../../lib/games/most-likely/types';
import { SettingsProps, usePeople } from '../kit';
import { Medal, join } from './parts';
import styles from './settings.module.scss';

const SECONDS: Record<number, string> = { 20: 'Quick', 45: 'Normal', 90: 'Relaxed' };

/** The lobby options. Everyone sees them; only the game master can change them. */
export default function Options({ settings, set }: SettingsProps<Settings>) {
  const people = usePeople();
  const change = (part: Partial<Settings>) => set?.({ ...settings, ...part });
  const chosen = settings.lineup.filter((id) => !people || people.some((p) => p.id === id));
  const picking = chosen.length > 0;

  const toggle = (id: string) => {
    if (chosen.includes(id)) return change({ lineup: chosen.filter((other) => other !== id) });
    if (chosen.length < MAX_LINEUP) change({ lineup: [...chosen, id] });
  };

  return (
    <div className={styles.options}>
      <Choice label="Questions" value={settings.rounds} choices={ROUND_CHOICES.map((n) => [n, String(n)])} set={set && ((rounds) => change({ rounds }))} />
      <Choice
        label="Time to vote"
        value={settings.seconds}
        choices={SECOND_CHOICES.map((n) => [n, `${SECONDS[n]} · ${n}s`])}
        set={set && ((seconds) => change({ seconds }))}
      />
      <Choice
        label="At the reveal"
        value={settings.showVoters ? 1 : 0}
        choices={[
          [1, 'Show who voted for whom'],
          [0, 'Only show the totals'],
        ]}
        set={set && ((value) => change({ showVoters: value === 1 }))}
      />

      <fieldset className={styles.group} disabled={!set}>
        <legend>Who can be voted for</legend>
        <p className={styles.note}>
          {picking
            ? chosen.length < MIN_LINEUP
              ? `Pick at least ${MIN_LINEUP}, or the game picks for you.`
              : `${chosen.length} picked, shuffled for every question. ${MAX_LINEUP} is the most.`
            : people && people.length > DEALT_LINEUP
              ? `A different ${DEALT_LINEUP} from the family photos for every question. ${set ? 'Tap faces to choose them yourself.' : ''}`
              : `Everyone in the family photos, shuffled for every question. ${set ? 'Tap faces to choose a smaller group.' : ''}`}
        </p>
        {people && (set || picking) && (
          <div className={styles.faces}>
            {people
              .filter((person) => set || chosen.includes(person.id))
              .map((person) => (
                <button
                  key={person.id}
                  type="button"
                  className={join(styles.person, chosen.includes(person.id) && styles.in)}
                  aria-pressed={chosen.includes(person.id)}
                  onClick={() => toggle(person.id)}
                >
                  <Medal person={person} className={styles.medal} />
                  <span>{person.name}</span>
                </button>
              ))}
          </div>
        )}
        {set && picking && (
          <button type="button" className={styles.clear} onClick={() => change({ lineup: [] })}>
            Back to a surprise lineup
          </button>
        )}
      </fieldset>
    </div>
  );
}

function Choice({ label, value, choices, set }: { label: string; value: number; choices: [number, string][]; set: ((value: number) => void) | null }) {
  return (
    <fieldset className={styles.group} disabled={!set}>
      <legend>{label}</legend>
      <div className={styles.chips}>
        {choices.map(([option, text]) => (
          <button key={option} type="button" className={option === value ? styles.on : undefined} aria-pressed={option === value} onClick={() => set?.(option)}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
