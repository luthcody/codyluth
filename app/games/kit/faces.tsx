import React, { useEffect, useState } from 'react';
import { Person } from '../../../lib/games/types';
import { api } from '../guess-who/api';
import Face from '../guess-who/face';
import styles from './kit.module.scss';

/** A player's round picture: their family photo, or their initial if they joined as a guest. It takes its size from the font size. */
export function PlayerFace({ player, className = '' }: { player: { name: string; person?: Person | null }; className?: string }) {
  return (
    <span className={`${styles.playerFace} ${className}`} aria-hidden="true">
      {player.person ? <Face person={player.person} /> : <i>{Array.from(player.name)[0]}</i>}
    </span>
  );
}

export type LeaderboardRow = { person: Person; games: number; wins: number; points: number };

/** One game's leaderboard, best first, or null while loading. */
export function useLeaderboard(kind: string) {
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  useEffect(() => {
    let stopped = false;
    setRows(null);
    api(`/leaderboard?kind=${encodeURIComponent(kind)}`).then(
      (result) => stopped || setRows(result.rows),
      () => stopped || setRows([]),
    );
    return () => {
      stopped = true;
    };
  }, [kind]);
  return rows;
}

/** A game's best players. Draws nothing until someone has finished a game. */
export function Leaderboard({ kind, most = 5, title = 'Leaderboard' }: { kind: string; most?: number; title?: string }) {
  const rows = useLeaderboard(kind);
  if (!rows?.length) return null;
  return (
    <section className={styles.board}>
      {title && <h2>{title}</h2>}
      <ol>
        {rows.slice(0, most).map((row, i) => (
          <li key={row.person.id} style={{ '--i': i } as React.CSSProperties}>
            <b>{i + 1}</b>
            <PlayerFace player={{ name: row.person.name, person: row.person }} />
            <span>{row.person.name}</span>
            <em>
              {row.wins} {row.wins === 1 ? 'win' : 'wins'}
            </em>
            <small>
              {row.points} {row.points === 1 ? 'pt' : 'pts'} in {row.games}
            </small>
          </li>
        ))}
      </ol>
    </section>
  );
}
