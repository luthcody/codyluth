import React, { useState } from 'react';
import games from '../games.module.scss';
import styles from './kit.module.scss';

type Props = {
  isMaster: boolean;
  masterName: string | null;
  masterAway: boolean;
  /** Whether this device has joined, so it could take over. */
  joined: boolean;
  paused: boolean;
  /** False in the lobby and once the game is over, when there's nothing to pause. */
  canPause: boolean;
  players: { id: string; name: string }[];
  /** The game's own helpers for the game master, such as skipping a round. */
  extra?: { type: string; label: string }[];
  busy: boolean;
  /** 'pause', 'resume', 'end', 'remove' (with a player id), 'claimMaster', or one of `extra`. */
  onAction(type: string, playerId?: string): void;
};

/**
 * The game master's controls. They are whoever started the game, and can pause it, help it
 * along, take someone out or end it. Nothing here can change who wins.
 */
export function MasterPanel({ isMaster, masterName, masterAway, joined, paused, canPause, players, extra = [], busy, onAction }: Props) {
  const [removing, setRemoving] = useState('');

  if (!isMaster)
    return (
      <p className={styles.masterNote}>
        <span className={styles.crown} aria-hidden="true" />
        {masterName ? `${masterName} is the game master.` : 'The game master is whoever started this game.'}
        {masterAway && joined && (
          <>
            {' '}
            They seem to be away.{' '}
            <button className={games.textButton} disabled={busy} onClick={() => onAction('claimMaster')}>
              Take over
            </button>
          </>
        )}
      </p>
    );

  return (
    <details className={styles.master} open={paused || undefined}>
      <summary>
        <span className={styles.crown} aria-hidden="true" />
        You&apos;re the game master
      </summary>
      <p className={games.hint}>You can keep the game moving. You can&apos;t change who wins.</p>
      <div className={styles.masterButtons}>
        {canPause && (
          <button className={paused ? games.primary : games.secondary} disabled={busy} onClick={() => onAction(paused ? 'resume' : 'pause')}>
            {paused ? 'Carry on' : 'Pause'}
          </button>
        )}
        {!paused &&
          extra.map((action) => (
            <button key={action.type} className={games.secondary} disabled={busy} onClick={() => onAction(action.type)}>
              {action.label}
            </button>
          ))}
        <button
          className={games.secondary}
          disabled={busy}
          onClick={() => window.confirm('End this game for everyone?') && onAction('end')}
        >
          End game
        </button>
      </div>
      {players.length > 0 && (
        <form
          className={games.inline}
          onSubmit={(event) => {
            event.preventDefault();
            const player = players.find((p) => p.id === removing);
            if (player && window.confirm(`Take ${player.name} out of the game?`)) onAction('remove', player.id);
            setRemoving('');
          }}
        >
          <select className={games.input} aria-label="Player to take out" value={removing} onChange={(event) => setRemoving(event.target.value)}>
            <option value="">Take someone out...</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button className={games.secondary} disabled={busy || !removing}>
            Remove
          </button>
        </form>
      )}
    </details>
  );
}

/** Covers the game while the game master has it paused. */
export function Paused({ isMaster, masterName }: { isMaster: boolean; masterName: string | null }) {
  return (
    <div className={styles.paused} role="status">
      <span className={styles.pauseBars} aria-hidden="true">
        <i />
        <i />
      </span>
      <strong>Paused</strong>
      <span>{isMaster ? 'Tap Carry on when everyone is ready.' : `${masterName || 'The game master'} will carry on in a moment.`}</span>
    </div>
  );
}
