import React from 'react';
import type { DemoSettings } from '../../../lib/games/demo';
import games from '../games.module.scss';
import { SettingsProps } from '../kit';

/** Lobby options. Everyone sees them; only the game master gets `set`. */
export default function Settings({ settings, set }: SettingsProps<DemoSettings>) {
  return (
    <fieldset className={games.rule} disabled={!set}>
      <legend>How many rounds?</legend>
      {[1, 3, 5].map((rounds) => (
        <label key={rounds}>
          <input type="radio" name="rounds" checked={settings.rounds === rounds} onChange={() => set?.({ rounds })} />
          {rounds}
        </label>
      ))}
    </fieldset>
  );
}
