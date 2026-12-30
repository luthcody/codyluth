'use client';

import React, { useEffect, useState } from 'react';
import styles from './sketch.module.scss';
import { TvProps } from '../kit/types';
import { useClock } from '../kit';
import { Settings, TEAM_NAMES, View, otherTeam } from '../../../lib/games/sketch/types';
import { Board } from './board';
import { Blanks, Fuse, Lineups, Mug, Scores, Stars, namesFrom, outcomeLine, teamClass, winnerLine } from './parts';
import { useSpelling } from './phone';

const SLIDE_MS = 9000;

/** The big screen: the drawing as it happens, the guesses flying in, and the score. */
export default function Tv({ view, room, size }: TvProps<View, Settings>) {
  const names = namesFrom(room.players);
  const seconds = useClock(room).secondsLeft(view.deadline ?? 0);
  const spelling = useSpelling(view);
  const [slide, setSlide] = useState(0);
  const result = view.result;
  const solo = view.mode === 'solo';
  const picker = room.masterAway ? names(view.drawer) : room.masterName || 'The game master';
  const done = view.phase === 'done';
  const stealing = view.phase === 'steal';
  const upNow = stealing ? otherTeam(view.turn) : view.turn;

  // When the game is over, the TV walks through every drawing.
  useEffect(() => {
    if (!done || view.history.length < 2) return;
    const timer = setInterval(() => setSlide((n) => n + 1), SLIDE_MS);
    return () => clearInterval(timer);
  }, [done, view.history.length]);

  const shown = done && view.history.length ? view.history[slide % view.history.length] : null;
  const sheet = shown ? shown.sheet : view.phase === 'reveal' && result ? result.sheet : view.sheet;
  const padWord = view.phase === 'teams' ? 'SKETCH' : view.phase === 'pick' ? '?' : spelling && result ? result.word : null;

  let headline: React.ReactNode;
  if (view.phase === 'teams') headline = <>Pick your teams</>;
  else if (view.phase === 'pick') headline = <><b>{names(view.drawer)}</b> is choosing a word</>;
  else if (view.phase === 'draw') headline = <><b>{names(view.drawer)}</b> is drawing{solo ? '' : ` for ${TEAM_NAMES[view.turn]}`}</>;
  else if (stealing) headline = <><b>Steal!</b> {TEAM_NAMES[upNow]}, shout it out</>;
  else if (view.phase === 'reveal' && result) headline = <><b>{outcomeLine(result, solo)}</b></>;
  else headline = <b>{winnerLine(view, names)}</b>;

  const tone = solo || view.phase === 'teams' ? '' : view.phase === 'reveal' ? teamClass(result?.scorer) : done ? teamClass(view.winner === 'tie' ? null : view.winner) : teamClass(upNow);

  return (
    <div className={`${styles.tv} ${tone}`} data-size={size} data-phase={view.phase}>
      <Board
        key={done ? `gallery${shown?.sheet}` : 'live'}
        code={room.code}
        sheet={sheet}
        live={view.phase === 'draw'}
        quick
        replay={done}
        word={padWord}
        cheer={view.phase === 'reveal' && result?.points ? result.n : 0}
        cheerInk={result?.scorer === 'blue' ? 3 : result?.scorer === 'red' ? 2 : 1}
        className={`${styles.tvPad} ${stealing ? styles.stealing : ''}`}
      >
        {stealing && <span className={styles.stamp}>STEAL</span>}
      </Board>

      <div className={styles.tvSide}>
        <p className={styles.tvRound}>{view.phase === 'teams' ? 'Sketch and Guess' : done ? 'Final score' : `Drawing ${view.n} of ${view.total}`}</p>
        <p key={`${view.phase}${view.n}`} className={styles.tvHeadline}>
          {(view.phase === 'pick' || view.phase === 'draw') && <Mug player={room.players.find((player) => player.id === view.drawer)} />}
          {headline}
          {view.phase === 'reveal' && result && result.points > 0 && <span className={styles.points}>+{result.points}</span>}
        </p>

        {view.phase === 'teams' && (
          <Lineups players={room.players} teams={view.teams} />
        )}

        {(view.phase === 'draw' || stealing || view.phase === 'reveal') && (
          <div className={styles.wordRow}>
            <Blanks blanks={view.blanks} word={view.phase === 'reveal' && !spelling ? view.word : null} />
            {view.stars && <Stars count={view.stars} />}
          </div>
        )}
        {(view.phase === 'draw' || stealing || view.phase === 'pick') && <Fuse seconds={seconds} of={view.phase === 'draw' ? view.drawFor / 1000 : view.phase === 'pick' ? 25 : 20} />}

        {(view.phase === 'draw' || stealing) && (
          <p className={styles.tvShout}>
            {stealing ? `${picker} taps whoever steals it` : solo ? `Shout it out! ${picker} taps whoever says it first` : `${TEAM_NAMES[view.turn]}, shout it out! ${picker} taps whoever says it first`}
          </p>
        )}

        {shown && (
          <p key={shown.sheet} className={styles.tvCaption}>
            <strong>{shown.word}</strong>
            <small>
              by {shown.drawerName}. {outcomeLine(shown, solo)}.
            </small>
          </p>
        )}

        {done && !solo && (
          <ol className={styles.tvList}>
            {view.history.slice(-8).map((round) => (
              <li key={round.n} className={`${teamClass(round.scorer)} ${round === shown ? styles.showing : ''}`}>
                <span>{round.word}</span>
                <small>{round.drawerName}</small>
                <b>{round.points ? `+${round.points}` : ''}</b>
              </li>
            ))}
          </ol>
        )}

        {view.phase !== 'teams' && <Scores view={view} players={room.players} lead={done} most={size === 'half' ? 8 : view.phase === 'pick' || done ? 7 : 6} />}
      </div>
    </div>
  );
}
