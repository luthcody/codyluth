import React, { useEffect, useState } from 'react';
import { RPS_TO_WIN, RpsView, THROWS, beats } from '../../../lib/games/mini/rps';
import { Seat } from '../../../lib/games/mini/types';
import { Thing } from './list';
import styles from './mini.module.scss';
import { MiniProps } from './props';

const SHAKE_MS = 1000;
const LOOK_MS = 2200;

export default function Rps({ view, players, seats, turn, running, busy, move }: MiniProps<RpsView>) {
  const played = view.rounds.length;
  // Each finished round is acted out once: the shake, then what they threw.
  const [seen, setSeen] = useState(played);
  const [stage, setStage] = useState<'shake' | 'look' | null>(null);
  useEffect(() => {
    if (played <= seen) return;
    setStage('shake');
    const timers = [
      setTimeout(() => setStage('look'), SHAKE_MS),
      setTimeout(() => {
        setStage(null);
        setSeen(played);
      }, SHAKE_MS + LOOK_MS),
    ];
    return () => timers.forEach(clearTimeout);
  }, [played, seen]);

  const acting = played > seen;
  const done = !acting && view.wins.includes(RPS_TO_WIN);
  const round = acting || done ? view.rounds[played - 1] : null;
  const open = round && (done || stage === 'look');
  const winner = round && beats(round);
  // Points go up when the throws show, not before.
  const wins = round && !open ? view.wins.map((n, seat) => n - (winner === seat ? 1 : 0)) : view.wins;

  // Two people on one phone pick one after the other, and the second mustn't see the first.
  const picker: Seat | undefined = acting ? undefined : turn[0];
  const shared = seats.length === 2;
  const [ready, setReady] = useState<string | null>(null);
  const handover = `${played}:${picker}`;
  const covered = shared && picker !== undefined && ready !== handover;

  return (
    <div className={styles.rps}>
      <div className={styles.score}>
        {players.map((player, seat) => (
          <span key={player.id} data-seat={seat} aria-label={`${player.name} has ${wins[seat]}`}>
            {Array.from({ length: RPS_TO_WIN }, (_, i) => (
              <i key={i} data-on={i < wins[seat] || undefined} />
            ))}
          </span>
        ))}
      </div>
      <div className={`${styles.throws} ${stage === 'shake' ? styles.shaking : ''}`}>
        {([0, 1] as Seat[]).map((seat) => {
          const thrown = open ? round[seat] : null;
          const own = !acting && !shared ? view.picks[seat] : null;
          return (
            <div key={seat} data-seat={seat} data-result={open && winner !== null ? (winner === seat ? 'won' : 'lost') : undefined} className={styles.throw}>
              {thrown || own ? <Thing key={`${played}${thrown}`} kind={(thrown || own)!} /> : <span aria-hidden="true">{view.picked[seat] && !acting ? '✓' : acting ? <Thing kind="rock" /> : '?'}</span>}
            </div>
          );
        })}
      </div>
      <p className={styles.call} aria-live="polite">
        {open
          ? winner === null
            ? 'Same! Go again.'
            : `${round[winner][0].toUpperCase()}${round[winner].slice(1)} takes it.`
          : acting
            ? 'Rock, paper, scissors...'
            : picker === undefined
              ? view.picked.some(Boolean) && running
                ? 'Locked in.'
                : ''
              : shared
                ? `${players[picker].name}'s pick`
                : 'Pick one'}
      </p>
      {covered ? (
        <button className={styles.pass} onClick={() => setReady(handover)}>
          Hand the phone to {players[picker!].name}, then tap here
        </button>
      ) : (
        <div className={styles.picks}>
          {THROWS.map((pick) => (
            <button key={pick} disabled={busy || picker === undefined || !running} onClick={() => move(picker!, { pick })}>
              <Thing kind={pick} />
              <span>{pick[0].toUpperCase() + pick.slice(1)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
