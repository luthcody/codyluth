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
 * A button that asks "sure?" on the page itself before it acts. A browser's own confirm box
 * can be switched off or swallowed on a phone, and then the button would do nothing at all.
 */
export function ConfirmButton({
  className,
  disabled,
  question,
  yes,
  sure = true,
  label,
  onConfirm,
  children,
}: {
  className?: string;
  disabled?: boolean;
  question: string;
  /** What the button that goes ahead says, such as "End it". */
  yes: string;
  /** False when there's nothing to lose, and one tap is enough. */
  sure?: boolean;
  /** A spoken name for a button that only shows a symbol. */
  label?: string;
  onConfirm(): void;
  children: React.ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" className={className} aria-label={label} disabled={disabled} onClick={() => (sure ? setAsking(true) : onConfirm())}>
        {children}
      </button>
    );
  return (
    <span className={styles.confirm} role="group" aria-label={question}>
      <span>{question}</span>
      <button
        type="button"
        className={games.primary}
        disabled={disabled}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {yes}
      </button>
      <button type="button" className={games.secondary} onClick={() => setAsking(false)}>
        No
      </button>
    </span>
  );
}

/**
 * The game master's controls. They are whoever started the game, and can pause it, help it
 * along, take someone out or end it. Nothing here can change who wins.
 */
export function MasterPanel({ isMaster, masterName, masterAway, joined, paused, canPause, players, extra = [], busy, onAction }: Props) {
  const [removing, setRemoving] = useState('');
  const [sure, setSure] = useState(false);
  const leaving = players.find((p) => p.id === removing);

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
        <ConfirmButton className={games.secondary} disabled={busy} question="End this game for everyone?" yes="End it" onConfirm={() => onAction('end')}>
          End game
        </ConfirmButton>
      </div>
      {players.length > 0 && (
        <form
          className={games.inline}
          onSubmit={(event) => {
            event.preventDefault();
            if (!leaving) return;
            if (!sure) return setSure(true);
            onAction('remove', leaving.id);
            setRemoving('');
            setSure(false);
          }}
        >
          <select className={games.input} aria-label="Player to take out" value={removing}
            onChange={(event) => {
              setRemoving(event.target.value);
              setSure(false);
            }}
          >
            <option value="">Take someone out...</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button className={sure && leaving ? games.primary : games.secondary} disabled={busy || !leaving}>
            {sure && leaving ? `Yes, take ${leaving.name} out` : 'Remove'}
          </button>
          {sure && leaving && (
            <button type="button" className={games.secondary} onClick={() => setSure(false)}>
              No
            </button>
          )}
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
