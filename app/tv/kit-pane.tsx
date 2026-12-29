import React from 'react';
import { GameView } from '../../lib/games/kit/types';
import { PlayerFace } from '../games/kit/faces';
import { JoinQr } from '../games/kit/qr';
import { GameEntry, TvSize } from '../games/kit/types';
import { useGame } from '../games/kit/use-game';
import styles from './tv.module.scss';

/** A game made with the kit, in one pane of the TV. The kit draws the lobby; the game draws the rest. */
export default function KitPane({ code, size, entry }: { code: string; size: TvSize; entry: GameEntry }) {
  const { room } = useGame(code, true);
  if (!room || room.phase === 'ended') return null;
  if (room.phase === 'lobby' || !room.game) return <Lobby room={room} entry={entry} />;
  return (
    <div className={styles.game} data-size={size}>
      <entry.Tv view={room.game} room={room} size={size} />
    </div>
  );
}

const MOST_SHOWN = 14;

function Lobby({ room, entry }: { room: GameView; entry: GameEntry }) {
  const missing = room.minPlayers - room.players.length;
  const extra = room.players.length - MOST_SHOWN;
  return (
    <div className={styles.kitLobby}>
      <section className={styles.join}>
        <h1>Join {entry.name}</h1>
        <div className={styles.scan}>
          <JoinQr code={room.code} className={styles.qr} />
          <div>
            <strong className={styles.code} role="img" aria-label={Array.from(room.code).join(' ')}>
              {Array.from(room.code).map((letter, i) => (
                <span key={i} aria-hidden="true">
                  {letter}
                </span>
              ))}
            </strong>
            <p>Scan with your phone and you&apos;re in. Nothing to type.</p>
          </div>
        </div>
      </section>
      <section>
        <ul className={styles.players}>
          {room.players.slice(0, MOST_SHOWN).map((p) => (
            <li key={p.id} className={`${styles.faced} ${p.online ? '' : styles.away}`}>
              <PlayerFace player={p} />
              {p.name}
            </li>
          ))}
          {extra > 0 && <li className={styles.away}>and {extra} more</li>}
        </ul>
        <p className={styles.next}>
          {!room.players.length
            ? 'Waiting for players'
            : missing > 0
              ? `Needs ${missing} more to start`
              : `Everyone in? ${room.masterName || 'The game master'} starts the game`}
        </p>
      </section>
    </div>
  );
}
