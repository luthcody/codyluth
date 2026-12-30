import React, { useState } from 'react';
import { COLUMNS, FourState, ROWS } from '../../../lib/games/mini/four';
import { PlayerFace } from '../kit/faces';
import styles from './mini.module.scss';
import { MiniProps } from './props';

export default function Four({ view, players, turn, running, busy, move }: MiniProps<FourState>) {
  const seat = turn[0];
  const canMove = seat !== undefined && running && !busy;
  const [aim, setAim] = useState<number | null>(null);
  return (
    <div className={styles.four} data-turn={seat} onPointerLeave={() => setAim(null)}>
      {Array.from({ length: COLUMNS }, (_, column) => {
        const full = view.cells[column] !== null;
        return (
          <button
            key={column}
            className={styles.column}
            data-aim={(canMove && aim === column && !full) || undefined}
            disabled={!canMove || full}
            aria-label={`Drop in column ${column + 1}`}
            onPointerEnter={(event) => event.pointerType === 'mouse' && setAim(column)}
            onClick={() => move(seat, { column })}
          >
            {Array.from({ length: ROWS }, (_, row) => {
              const at = row * COLUMNS + column;
              const owner = view.cells[at];
              return (
                <span key={row} className={styles.hole}>
                  {owner !== null && (
                    <span
                      className={`${styles.disc} ${view.line?.includes(at) ? styles.winning : ''} ${view.last === at ? styles.latest : ''}`}
                      data-seat={owner}
                      style={{ '--drop': row + 1 } as React.CSSProperties}
                    >
                      <PlayerFace player={players[owner]} />
                    </span>
                  )}
                </span>
              );
            })}
          </button>
        );
      })}
    </div>
  );
}
