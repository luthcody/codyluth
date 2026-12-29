import React from 'react';
import { LogEntry, Team } from '../../../lib/games/types';
import styles from '../games.module.scss';

export const TEAM_NAMES: Record<Team, string> = { blue: 'Blue team', red: 'Red team' };
export const TEAMS: Team[] = ['blue', 'red'];

export const Dots = () => (
  <span className={styles.dots} aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);

export function LogText({ entry }: { entry: LogEntry }) {
  if (entry.kind === 'guess')
    return (
      <>
        {entry.by} guessed {entry.personName}: <strong>{entry.correct ? 'right!' : 'wrong'}</strong>
      </>
    );
  return (
    <>
      {entry.by}: {entry.text || 'asked out loud'}{' '}
      <strong>{entry.answer ? (entry.answer === 'yes' ? 'Yes' : 'No') : '...'}</strong>
    </>
  );
}
