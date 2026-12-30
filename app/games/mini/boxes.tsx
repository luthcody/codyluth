import React from 'react';
import { BoxesState, FLAT, SIDE, boxCount } from '../../../lib/games/mini/boxes';
import { Seat } from '../../../lib/games/mini/types';
import { PlayerFace } from '../kit/faces';
import styles from './mini.module.scss';
import { MiniProps } from './props';

const percent = (n: number) => `${(n / SIDE) * 100}%`;

export default function Boxes({ view, players, turn, running, busy, move }: MiniProps<BoxesState>) {
  const seat = turn[0];
  const canMove = seat !== undefined && running && !busy;
  return (
    <div className={styles.boxesGame}>
      <div className={styles.counts}>
        {([0, 1] as Seat[]).map((one) => (
          <span key={one} data-seat={one}>
            {boxCount(view, one)}
          </span>
        ))}
      </div>
      <div className={styles.boxes} data-turn={seat}>
        {view.boxes.map(
          (owner, box) =>
            owner !== null && (
              <span key={box} className={styles.box} data-seat={owner} style={{ left: percent(box % SIDE), top: percent(Math.floor(box / SIDE)) }}>
                <PlayerFace player={players[owner]} />
              </span>
            ),
        )}
        {view.lines.map((owner, line) => {
          const flat = line < FLAT;
          const at = flat ? line : line - FLAT;
          const across = flat ? SIDE : SIDE + 1;
          const x = at % across;
          const y = Math.floor(at / across);
          return (
            <button
              key={line}
              className={`${styles.line} ${flat ? styles.flat : styles.tall} ${view.last === line ? styles.latest : ''}`}
              data-seat={owner ?? undefined}
              style={{ left: percent(x), top: percent(y) }}
              disabled={!canMove || owner !== null}
              aria-label={`Line ${flat ? 'across' : 'down'}, row ${y + 1}, ${x + 1}`}
              onClick={() => move(seat, { line })}
            />
          );
        })}
        {Array.from({ length: (SIDE + 1) ** 2 }, (_, i) => (
          <i key={i} className={styles.dot} style={{ left: percent(i % (SIDE + 1)), top: percent(Math.floor(i / (SIDE + 1))) }} />
        ))}
      </div>
    </div>
  );
}
