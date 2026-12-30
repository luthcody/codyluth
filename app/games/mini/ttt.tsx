import React, { useEffect, useState } from 'react';
import { TTT_ROUNDS, TTT_TO_WIN, TttState } from '../../../lib/games/mini/ttt';
import { Mark } from './list';
import styles from './mini.module.scss';
import { MiniProps } from './props';

/** How long a finished round stays up before the next one. */
const LOOK_MS = 1900;

export default function Ttt({ view, players, turn, running, busy, move }: MiniProps<TttState>) {
  const { rounds, before } = view;
  const [seen, setSeen] = useState(rounds);
  const over = view.wins.includes(TTT_TO_WIN) || rounds >= TTT_ROUNDS;
  const looking = rounds > seen && !over && !!before;
  useEffect(() => {
    if (rounds <= seen) return;
    const timer = setTimeout(() => setSeen(rounds), LOOK_MS);
    return () => clearTimeout(timer);
  }, [rounds, seen]);

  const board = looking ? before : view;
  const winner = board.line && board.cells[board.line[0]];
  const ended = looking || over;
  const seat = turn[0];
  const canMove = seat !== undefined && running && !busy && !ended;
  return (
    <div className={styles.ttt}>
      <div className={styles.score}>
        {players.map((player, i) => (
          <span key={player.id} data-seat={i} aria-label={`${player.name} has ${view.wins[i]}`}>
            {Array.from({ length: TTT_TO_WIN }, (_, n) => (
              <i key={n} data-on={n < view.wins[i] || undefined} />
            ))}
          </span>
        ))}
      </div>
      <p className={styles.call} aria-live="polite">
        {ended ? (winner === null ? 'A draw!' : `${players[winner].name} takes the round.`) : `Round ${rounds + 1} of ${TTT_ROUNDS}`}
      </p>
      <div className={styles.squares}>
        {board.cells.map((owner, cell) => (
          <button
            key={cell}
            data-seat={owner ?? undefined}
            data-won={board.line?.includes(cell) || undefined}
            disabled={!canMove || owner !== null}
            aria-label={`Square ${cell + 1}${owner === null ? '' : `, ${players[owner].name}`}`}
            onClick={() => move(seat, { cell, round: rounds })}
          >
            {owner !== null && <Mark seat={owner} />}
          </button>
        ))}
      </div>
    </div>
  );
}
