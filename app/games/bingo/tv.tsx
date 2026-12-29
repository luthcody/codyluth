'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BingoSettings, BingoView, PARTY_MS, SHOUT_WINDOW_MS } from '../../../lib/games/bingo';
import { Person } from '../../../lib/games/types';
import { Face, TvProps, calm, tellDots } from '../kit';
import styles from './bingo.module.scss';
import { confetti, screenMiddle, splash } from './effects';
import { Ring, Stamp, Tiles, goalText, listNames, nameOf, useGameNow, useSecondsLeft, winText } from './parts';
import Tumbler from './tumbler';

const INK = ['--hot', '--accent', '--strong'];
const VOICE_KEY = 'bingo-voice';

/** The big screen: faces tumbling on the left, the face just called in the middle, and how close everyone is. */
export default function Tv({ view, room, size }: TvProps<BingoView, BingoSettings>) {
  const box = useRef<HTMLDivElement>(null);
  const spot = useRef<HTMLDivElement>(null);
  const now = useGameNow(room);
  const time = now();
  const [voice, setVoice] = useVoice();

  const people = new Map(view.pool.map((person) => [person.id, person]));
  const current = people.get(view.calls[view.calls.length - 1]);
  const waiting = view.pool.filter((person) => !view.calls.includes(person.id));
  const names = (id: string) => nameOf(room.players, id);
  const here = new Set(room.players.map((p) => p.id));
  // Players who picked themselves from the family photos get their face beside their name.
  const personOf = (id: string) => room.players.find((p) => p.id === id)?.person || null;
  const stageWinners = view.winners.filter((w) => w.stage === view.stage);
  const lineWinners = view.winners.filter((w) => w.stage === 'line');
  const partying = view.phase === 'play' && !!view.partyUntil && time < view.partyUntil;
  const shoutLeft = useSecondsLeft(now, view.closeAt);
  const startLeft = useSecondsLeft(now, view.calls.length ? null : view.nextAt);
  useSecondsLeft(now, partying ? view.partyUntil : null); // redraws when the cheering ends

  // Each new face: ink flies, the background dots jump, and the caller says the name.
  const currentId = current?.id;
  const currentName = current?.name;
  useEffect(() => {
    if (!currentId || !spot.current || !box.current) return;
    const timer = setTimeout(() => {
      if (!spot.current || !box.current) return;
      const inner = spot.current.getBoundingClientRect();
      const outer = box.current.getBoundingClientRect();
      splash(box.current, inner.left + inner.width / 2 - outer.left, inner.top + inner.height * 0.4 - outer.top, INK, 22, outer.height * 0.7);
      tellDots({ type: 'burst', ...screenMiddle(spot.current), color: '--accent', strength: 0.7 });
    }, calm() ? 0 : 520); // as the face lands
    if (voice && currentName) say(currentName);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new face should set this off
  }, [currentId]);

  // Someone shouted, or the round finished.
  const cheers = view.winners.length;
  useEffect(() => {
    if (!cheers) return;
    confetti(box.current, INK, size === 'quarter' ? 50 : 90);
    if (voice) say('Bingo!');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cheers]);

  const closest = view.progress
    .filter((p) => here.has(p.playerId))
    .sort((a, b) => a.need - b.need || b.stamps - a.stamps);
  const rows = size === 'half' ? 7 : 6;
  const showing = view.closeAt ? 'shout' : view.phase === 'over' ? 'over' : partying ? 'party' : current ? 'call' : 'ready';

  return (
    <div ref={box} className={styles.tv} data-size={size} data-showing={showing} data-crowd={view.pool.length > 20 ? 'big' : 'small'}>
      <div className={styles.machine}>
        <Tumbler people={waiting} paused={room.paused || view.phase === 'over' || !!view.closeAt} kick={view.calls.length} />
        <p className={styles.left}>
          {waiting.length ? (
            <>
              <b key={waiting.length}>{waiting.length}</b> still tumbling
            </>
          ) : (
            'All out!'
          )}
        </p>
      </div>

      <div ref={spot} className={styles.spot}>
        {showing === 'ready' && (
          <div className={styles.eyes}>
            <Tiles lively />
            <p className={styles.headline}>Eyes down!</p>
            <p className={styles.number} key={startLeft}>
              {startLeft}
            </p>
          </div>
        )}

        {showing === 'call' && current && (
          <div className={styles.call} key={current.id}>
            <span className={styles.bigBall}>
              <Face person={current} />
              <Ring
                until={view.nextAt}
                length={view.partyUntil === view.nextAt ? PARTY_MS : view.speed}
                now={time}
                paused={room.paused}
              />
              <i className={styles.order}>{view.calls.length}</i>
            </span>
            <p className={styles.name} style={{ fontSize: `calc(var(--u) * ${nameSize(current.name)})` }} aria-live="polite" aria-label={current.name}>
              {letterWords(current.name).map((word, w) => (
                <span key={w}>
                  {word.map(({ letter, i }) => (
                    <i key={i} style={{ '--i': i } as React.CSSProperties} aria-hidden="true">
                      {letter}
                    </i>
                  ))}
                </span>
              ))}
            </p>
            <p className={styles.goal}>Playing for {goalText(view.stage)}</p>
          </div>
        )}

        {showing === 'shout' && (
          <div className={styles.cheer}>
            <Tiles lively />
            <p className={styles.headline} style={crowded(listNames(stageWinners.map((w) => names(w.playerId))))}>{listNames(stageWinners.map((w) => names(w.playerId)))}!</p>
            <p className={styles.goal}>
              Anyone else? <b key={shoutLeft}>{shoutLeft}</b>
            </p>
            <span className={styles.drain} style={{ animationDuration: `${SHOUT_WINDOW_MS}ms` }} />
          </div>
        )}

        {showing === 'party' && (
          <div className={styles.cheer}>
            <p className={styles.kicker}>{winText('line')}</p>
            <p className={styles.headline} style={crowded(listNames(lineWinners.map((w) => names(w.playerId))))}>{listNames(lineWinners.map((w) => names(w.playerId)))}</p>
            <WinningCards winners={lineWinners} />
            <p className={styles.goal}>Now for the whole card...</p>
          </div>
        )}

        {showing === 'over' && (
          <div className={styles.cheer}>
            <Tiles lively />
            <p className={styles.headline} style={crowded(listNames(stageWinners.map((w) => names(w.playerId))))}>{listNames(stageWinners.map((w) => names(w.playerId)))} won!</p>
            <WinningCards winners={stageWinners} />
            {view.goal === 'both' && lineWinners.length > 0 && (
              <p className={styles.goal}>First line: {listNames(lineWinners.map((w) => names(w.playerId)))}</p>
            )}
          </div>
        )}
      </div>

      <ol className={styles.race} aria-label="How close everyone is">
        {closest.slice(0, rows).map((player) => {
          const won = stageWinners.some((w) => w.playerId === player.playerId);
          return (
            <li key={player.playerId} className={won ? styles.done : player.need <= 1 ? styles.hot : ''}>
              {personOf(player.playerId) && (
                <span className={styles.who}>
                  <Face person={personOf(player.playerId)!} />
                </span>
              )}
              <strong>{names(player.playerId)}</strong>
              <span className={styles.pips}>
                {won ? (
                  <b>Bingo!</b>
                ) : player.need === 1 ? (
                  <b>One to go!</b>
                ) : player.need === 0 ? (
                  <b>Shout!</b>
                ) : player.need <= 3 ? (
                  Array.from({ length: player.need }, (_, i) => <i key={i} />)
                ) : (
                  <span>{player.need} to go</span>
                )}
              </span>
            </li>
          );
        })}
        {closest.length > rows && <li className={styles.more}>and {closest.length - rows} more</li>}
      </ol>

      <div className={styles.board} style={{ '--count': view.pool.length } as React.CSSProperties} aria-label="Faces called so far">
        {view.pool.map((person) => {
          const order = view.calls.indexOf(person.id);
          return (
            <span key={person.id} className={order < 0 ? '' : order === view.calls.length - 1 ? styles.newest : styles.out}>
              <Face person={person} />
            </span>
          );
        })}
      </div>

      <button type="button" className={styles.voice} onClick={() => setVoice(!voice)} aria-pressed={voice}>
        {voice ? 'Caller voice: on' : 'Caller voice: off'}
      </button>
    </div>
  );
}

/** Long names get smaller letters, so the longest word still fits on one line. */
function nameSize(name: string) {
  const longest = Math.max(...name.split(' ').map((word) => word.length));
  return Math.min(5.6, 40 / Math.max(1, longest)).toFixed(2);
}

/** The name's letters grouped into words, each letter numbered so they can pop in one after another. */
function letterWords(name: string) {
  let i = 0;
  return name.split(' ').filter(Boolean).map((word) => Array.from(word).map((letter) => ({ letter, i: i++ })));
}

/** Smaller type when several people share a win. */
const crowded = (text: string) => (text.length > 20 ? { fontSize: 'calc(var(--u) * 2.7)' } : undefined);

/** Small copies of the cards that won, with the winning squares stamped. */
function WinningCards({ winners }: { winners: BingoView['winners'] }) {
  return (
    <div className={styles.proof}>
      {winners.slice(0, 3).map((winner) => (
        <span
          key={winner.playerId + winner.stage}
          className={styles.mini}
          style={{ '--size': Math.round(Math.sqrt(winner.cells.length)) } as React.CSSProperties}
        >
          {winner.cells.map((person: Person | null, i: number) => (
            <i key={i} className={winner.squares.includes(i) ? styles.lined : ''} style={{ '--step': winner.squares.indexOf(i) } as React.CSSProperties}>
              {person && <Face person={person} />}
              {winner.squares.includes(i) && <Stamp index={i} />}
            </i>
          ))}
        </span>
      ))}
    </div>
  );
}

/** Whether the TV reads names out. Remembered on the TV, and on unless someone turns it off. */
function useVoice() {
  const [voice, setVoice] = useState(true);
  useEffect(() => {
    try {
      if (!('speechSynthesis' in window) || localStorage.getItem(VOICE_KEY) === 'off') setVoice(false);
    } catch {
      // Private browsing: leave it on for this visit.
    }
  }, []);
  const change = (on: boolean) => {
    setVoice(on);
    try {
      localStorage.setItem(VOICE_KEY, on ? 'on' : 'off');
      if (on) say('Bingo!');
      else window.speechSynthesis?.cancel();
    } catch {
      // Nothing to remember it in.
    }
  };
  return [voice, change] as const;
}

/** Reads a name out, on TVs and browsers that can. Staying silent is fine. */
function say(text: string) {
  try {
    const speech = window.speechSynthesis;
    if (!speech) return;
    speech.cancel();
    const line = new SpeechSynthesisUtterance(text);
    line.rate = 0.95;
    line.pitch = 1.15;
    speech.speak(line);
  } catch {
    // No voice on this screen.
  }
}
