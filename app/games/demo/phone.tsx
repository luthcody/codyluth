import React from 'react';
import type { DemoView } from '../../../lib/games/demo';
import { Countdown, PhoneProps } from '../kit';
import styles from './demo.module.scss';
import { Scores } from './scores';

export default function Phone({ view, room, me, send, busy }: PhoneProps<DemoView>) {
  const mine = view.picks[me.id];
  if (view.step === 'done') return <Scores view={view} room={room} final />;
  return (
    <div className={styles.phone}>
      <p className={styles.round}>
        Round {view.round} of {view.rounds} <Countdown room={room} until={view.until} />
      </p>
      {view.step === 'pick' ? (
        <>
          <h2>{mine ? `${me.name}, you picked ${mine}. Change it?` : `${me.name}, pick a number nobody else will`}</h2>
          <div className={styles.numbers}>
            {[1, 2, 3, 4, 5].map((number) => (
              <button key={number} className={mine === number ? styles.chosen : undefined} disabled={busy} onClick={() => send({ type: 'pick', number })}>
                {number}
              </button>
            ))}
          </div>
          <p>
            {view.picked.length} of {room.players.length} have picked.
          </p>
        </>
      ) : (
        <Scores view={view} room={room} />
      )}
    </div>
  );
}
