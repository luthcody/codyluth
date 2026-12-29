import React from 'react';
import type { DemoView } from '../../../lib/games/demo';
import { Countdown, TvProps } from '../kit';
import styles from './demo.module.scss';
import { Scores } from './scores';

/** The TV gets the same view as someone who hasn't joined: no picks until the reveal. */
export default function Tv({ view, room, size }: TvProps<DemoView>) {
  return (
    <div className={styles.tv} data-size={size}>
      {view.step === 'pick' ? (
        <>
          <h1>
            Round {view.round} of {view.rounds} <Countdown room={room} until={view.until} />
          </h1>
          <p>Pick a number from 1 to 5 on your phone. You only score it if nobody else picks it.</p>
          <ul className={styles.waitingOn}>
            {room.players.map((p) => (
              <li key={p.id} className={view.picked.includes(p.id) ? styles.picked : undefined}>
                {p.name}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Scores view={view} room={room} final={view.step === 'done'} />
      )}
    </div>
  );
}
