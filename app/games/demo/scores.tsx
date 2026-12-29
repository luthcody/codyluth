import React from 'react';
import type { DemoView } from '../../../lib/games/demo';
import { GameView } from '../kit';
import styles from './demo.module.scss';

/** Everyone's pick and score. Used on the phone and on the TV. */
export function Scores({ view, room, final = false }: { view: DemoView; room: GameView; final?: boolean }) {
  const counts: Record<number, number> = {};
  for (const pick of Object.values(view.picks)) counts[pick] = (counts[pick] || 0) + 1;
  const players = [...room.players].sort((a, b) => (view.scores[b.id] || 0) - (view.scores[a.id] || 0));
  return (
    <div className={styles.scores}>
      <h2>{final ? `${players[0]?.name || 'Nobody'} wins!` : 'The picks are in'}</h2>
      <ol>
        {players.map((p, i) => {
          const pick = view.picks[p.id];
          return (
            <li key={p.id} style={{ '--i': i } as React.CSSProperties}>
              <span>{p.name}</span>
              {!final && <b className={pick && counts[pick] === 1 ? styles.lone : undefined}>{pick || '-'}</b>}
              <strong>{view.scores[p.id] || 0}</strong>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
