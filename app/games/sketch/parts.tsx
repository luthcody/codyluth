'use client';

import React from 'react';
import styles from './sketch.module.scss';
import { KitPlayer, PlayerFace } from '../kit';
import { Guess, Round, TEAMS, TEAM_NAMES, Team, View } from '../../../lib/games/sketch/types';

export type Names = (id: string | null) => string;

export const teamClass = (team: Team | null | undefined) => (team ? styles[team] : '');

/** One, two or three stars: how hard the word is. */
export function Stars({ count }: { count: number }) {
  return (
    <span className={styles.stars} role="img" aria-label={`${count} of 3 stars`}>
      {[1, 2, 3].map((n) => (
        <i key={n} className={n <= count ? styles.starOn : undefined} />
      ))}
    </span>
  );
}

/** The answer as empty boxes, or filled in once it's known. */
export function Blanks({ blanks, word }: { blanks: number[] | null; word: string | null }) {
  if (!blanks) return null;
  const words = word ? word.split(' ') : null;
  return (
    <div className={`${styles.blanks} ${words ? styles.solved : ''}`} aria-label={word || `${blanks.length} word${blanks.length > 1 ? 's' : ''}: ${blanks.join(' and ')} letters`}>
      {blanks.map((length, w) => (
        <span key={w} className={styles.blankWord}>
          {Array.from({ length }, (_, i) => (
            <i key={i} style={{ animationDelay: `${(w * 4 + i) * 45}ms` }}>
              {words?.[w]?.[i] || ''}
            </i>
          ))}
        </span>
      ))}
    </div>
  );
}

const FUSE = 20;

/** The timer: a line of dots that burns down from the right. */
export function Fuse({ seconds, of }: { seconds: number; of: number }) {
  const lit = Math.ceil((Math.min(seconds, of) / Math.max(1, of)) * FUSE);
  return (
    <div className={`${styles.fuse} ${seconds <= 10 ? styles.hurry : ''}`} role="timer" aria-label={`${seconds} seconds left`}>
      <span className={styles.fuseDots} aria-hidden="true">
        {Array.from({ length: FUSE }, (_, i) => (
          <i key={i} className={i < lit ? (i === lit - 1 ? styles.spark : styles.lit) : undefined} />
        ))}
      </span>
      <b key={seconds <= 10 ? seconds : 'steady'}>{seconds}</b>
    </div>
  );
}

/** The latest guesses, newest at the bottom. */
export function Feed({ guesses, names, teams, most, empty, players = [] }: { guesses: Guess[]; names: Names; teams: View['teams']; most: number; empty?: string; players?: KitPlayer[] }) {
  const first = Math.max(0, guesses.length - most);
  return (
    <ol className={styles.feed} aria-live="polite">
      {!guesses.length && empty && <li className={styles.feedEmpty}>{empty}</li>}
      {guesses.slice(first).map((guess, i) => (
        <li key={first + i} className={`${styles.guess} ${styles[guess.verdict]} ${teamClass(teams[guess.by])}`}>
          <Mug player={players.find((player) => player.id === guess.by)} />
          <small>{names(guess.by)}</small>
          <span>{guess.text}</span>
          {guess.verdict === 'close' && <em>so close</em>}
          {guess.verdict === 'right' && <em>yes!</em>}
        </li>
      ))}
    </ol>
  );
}

/** With no teams: everyone's own points, highest first, with whoever is drawing marked. */
function Ladder({ view, players, lead, most = 8 }: { view: View; players: KitPlayer[]; lead?: boolean; most?: number }) {
  const ranked = players
    .map((player, seat) => ({ player, seat, points: view.points[player.id] || 0 }))
    .sort((a, b) => b.points - a.points || a.seat - b.seat);
  const top = ranked[0]?.points || 0;
  return (
    <ol className={styles.ladder}>
      {ranked.slice(0, most).map(({ player, points }, i) => (
        <li
          key={player.id}
          className={`${view.drawer === player.id && view.phase !== 'done' ? styles.theirTurn : ''} ${lead ? (view.winners.includes(player.id) ? styles.won : '') : points > 0 && points === top ? styles.ahead : ''}`}
          style={{ animationDelay: `${i * 50}ms` }}
        >
          <Mug player={player} />
          <span>{player.name}</span>
          {view.drawer === player.id && view.phase !== 'done' && <em>drawing</em>}
          <b key={points}>{points}</b>
        </li>
      ))}
      {ranked.length > most && <li className={styles.ladderMore}>and {ranked.length - most} more</li>}
    </ol>
  );
}

/** The points: both teams', with the team whose turn it is lit up, or everyone's own when there are no teams. */
export function Scores({ view, lead, players = [], most }: { view: View; lead?: boolean; players?: KitPlayer[]; most?: number }) {
  if (view.mode === 'solo') return <Ladder view={view} players={players} lead={lead} most={most} />;
  return (
    <div className={styles.scores}>
      {TEAMS.map((team) => (
        <div key={team} className={`${styles.score} ${teamClass(team)} ${view.turn === team && view.phase !== 'done' ? styles.theirTurn : ''} ${lead && view.winner === team ? styles.won : ''}`}>
          <small>{TEAM_NAMES[team]}</small>
          <b key={view.scores[team]}>{view.scores[team]}</b>
        </div>
      ))}
    </div>
  );
}

/** What happened at the end of a turn, in a sentence. */
export function outcomeLine(round: Round, solo = false) {
  if (round.outcome === 'guessed') return solo ? `${round.byName} got it` : `${round.byName} got it for ${TEAM_NAMES[round.team]}`;
  if (round.outcome === 'stolen') return `${round.byName} stole it for ${TEAM_NAMES[round.scorer!]}`;
  if (round.outcome === 'skipped') return 'This one was skipped';
  return 'Nobody got it';
}

/** Who won, in a sentence. */
export function winnerLine(view: View, names: Names) {
  if (view.mode !== 'solo') return view.winner === 'tie' ? "It's a tie!" : `${TEAM_NAMES[view.winner || 'blue']} wins!`;
  if (!view.winners.length) return 'Nobody scored!';
  if (view.winners.length === 1) return `${names(view.winners[0])} wins!`;
  if (view.winners.length === 2) return `${names(view.winners[0])} and ${names(view.winners[1])} tie!`;
  return "It's a tie!";
}

export const namesFrom = (players: { id: string; name: string }[]): Names => (id) => players.find((player) => player.id === id)?.name || 'Someone';

/** A player's face (or their initial, for a guest), sized to sit beside their name. Nothing if they have left. */
export function Mug({ player }: { player: KitPlayer | undefined }) {
  return player ? <PlayerFace player={player} className={styles.mug} /> : null;
}

/** Who is on each team. */
export function Lineups({ players, teams, me }: { players: KitPlayer[]; teams: View['teams']; me?: string }) {
  return (
    <div className={styles.lineups}>
      {TEAMS.map((team) => (
        <section key={team} className={`${styles.lineup} ${teamClass(team)}`}>
          <h3>{TEAM_NAMES[team]}</h3>
          <ul>
            {players
              .filter((player) => teams[player.id] === team)
              .map((player, i) => (
                <li key={player.id} className={player.id === me ? styles.meChip : undefined} style={{ animationDelay: `${i * 60}ms` }}>
                  <Mug player={player} />
                  {player.name}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
