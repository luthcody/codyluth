import React from 'react';
import { Entry, Rating, View, pieces, sentence } from '../../../lib/games/blanks/types';
import { KitPlayer } from '../../../lib/games/kit/types';
import { PlayerFace } from '../kit';
import styles from './blanks.module.scss';

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

/** "Ann", "Ann and Bob", "Ann, Bob and Cy". */
export const listNames = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

export const nameOf = (players: KitPlayer[], id: string | null) => players.find((p) => p.id === id)?.name || 'Someone';

/** The game's mark, and what an empty blank looks like: three dots, thinking. */
export const Dots = ({ className }: { className?: string }) => (
  <span className={cx(styles.dots, className)} aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);

export function Badge({ rating }: { rating: Rating }) {
  return (
    <span className={styles.badge} title={rating === 'adult' ? 'Adults only' : 'For everyone'}>
      {rating === 'adult' ? '18+' : 'G'}
      <span className={styles.hidden}>{rating === 'adult' ? ', adults only' : ', for everyone'}</span>
    </span>
  );
}

/** The question card, with whichever answers are in its blanks. */
export function Prompt({ prompt, cards = [], className, style }: { prompt: string; cards?: string[]; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={cx(styles.prompt, className)} style={style}>
      <p>
        <span className={styles.hidden}>{sentence(prompt, cards)}</span>
        <span aria-hidden="true">
          {pieces(prompt, cards).map((piece, i) =>
            'text' in piece ? (
              <React.Fragment key={i}>{piece.text}</React.Fragment>
            ) : piece.card ? (
              <mark key={`${i}${piece.card}`}>{piece.card}</mark>
            ) : (
              <Dots key={i} />
            ),
          )}
        </span>
      </p>
    </div>
  );
}

type Shown = Pick<Entry, 'id' | 'cards'> & { by: string | null };

/** The answers on the table, face down until their turn. With `onPick` they can be chosen. */
export function Table({
  entries,
  open,
  lit,
  winner,
  players,
  onPick,
}: {
  entries: Shown[];
  /** How many have been turned over. */
  open: number;
  /** The one in the question card right now. */
  lit: string | null;
  winner?: string | null;
  players: KitPlayer[];
  onPick?: (id: string) => void;
}) {
  const cards = entries.reduce((sum, entry) => sum + entry.cards.length, 0);
  return (
    <ul className={styles.table} data-count={cards > 8 ? 'lots' : cards > 4 ? 'some' : 'few'}>
      {entries.map((entry, i) => {
        const up = i < open;
        const body = up ? (
          <>
            {entry.cards.map((card, n) => (
              <span key={n}>{card}</span>
            ))}
            {entry.by && <small>{nameOf(players, entry.by)}</small>}
          </>
        ) : (
          <Dots />
        );
        const looks = cx(styles.card, entry.cards.every((card) => card.length <= 12) && styles.punchy, !up && styles.down, up && lit === entry.id && styles.lit, winner === entry.id && styles.won, !!winner && winner !== entry.id && styles.lost);
        return (
          <li key={`${entry.id}${up}`} style={{ '--i': i } as React.CSSProperties}>
            {onPick && up ? (
              <button type="button" className={looks} aria-pressed={lit === entry.id} onClick={() => onPick(entry.id)}>
                {body}
              </button>
            ) : (
              <div className={looks}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Everyone at the table: their points, whose turn it is to judge, and who has put a card down. */
export function Seats({ view, players, me }: { view: View; players: KitPlayer[]; me?: string }) {
  const winner = view.entries.find((entry) => entry.id === view.winner)?.by;
  return (
    <ul className={styles.seats} data-count={players.length > 8 ? 'lots' : undefined}>
      {players.map((player) => {
        const judge = player.id === view.judge && view.phase !== 'over';
        const played = view.played.includes(player.id);
        return (
          <li key={player.id} className={cx(judge && styles.isJudge, played && styles.isIn, !player.online && styles.away, player.id === winner && styles.scored, player.id === me && styles.isMe)}>
            <span className={styles.seatFace}>
              <PlayerFace player={player} />
              {played && <i aria-label="has played">✓</i>}
            </span>
            <span className={styles.seatName}>{player.name}</span>
            {judge ? <em>Judge</em> : null}
            <b key={view.scores[player.id] || 0} aria-label={`${view.scores[player.id] || 0} points`}>
              {view.scores[player.id] || 0}
            </b>
          </li>
        );
      })}
    </ul>
  );
}

/** Everyone in order of points, for the end. */
export function Ranking({ view, players }: { view: View; players: KitPlayer[] }) {
  const ranked = [...players].sort((a, b) => (view.scores[b.id] || 0) - (view.scores[a.id] || 0));
  return (
    <ol className={styles.ranking} data-count={players.length > 8 ? 'lots' : undefined}>
      {ranked.map((player, i) => (
        <li key={player.id} className={cx((view.scores[player.id] || 0) >= view.target && styles.champion)} style={{ '--i': i } as React.CSSProperties}>
          <PlayerFace player={player} />
          <span>{player.name}</span>
          <b>{view.scores[player.id] || 0}</b>
        </li>
      ))}
    </ol>
  );
}

/** Dots raining over the box it's in. The same every time, so nothing random happens while drawing. */
export function Shower() {
  return (
    <span className={styles.shower} aria-hidden="true">
      {Array.from({ length: 36 }, (_, i) => (
        <i
          key={i}
          style={
            {
              left: `${(i * 61) % 100}%`,
              animationDelay: `${((i * 37) % 60) * 18}ms`,
              '--drift': `${((i * 53) % 17) - 8}`,
              '--big': 0.6 + ((i * 29) % 10) / 9,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}

export const champions = (view: View, players: KitPlayer[]) => {
  const most = Math.max(...Object.values(view.scores), 0);
  return players.filter((p) => most > 0 && view.scores[p.id] === most);
};
