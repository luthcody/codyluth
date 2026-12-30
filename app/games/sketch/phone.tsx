'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './sketch.module.scss';
import { PhoneProps } from '../kit/types';
import { KitPlayer } from '../../../lib/games/kit/types';
import { calm, tellDots, useClock } from '../kit';
import { Settings, TEAMS, TEAM_NAMES, Team, View, otherTeam } from '../../../lib/games/sketch/types';
import { Board } from './board';
import { Pad } from './pad';
import { Blanks, Fuse, Lineups, Mug, Names, Scores, Stars, namesFrom, outcomeLine, teamClass, winnerLine } from './parts';

type Props = PhoneProps<View, Settings>;

const SPELL_MS = 3800;

/** True for a few seconds after a turn ends, while the dots spell the answer. */
export function useSpelling(view: View) {
  const key = view.phase === 'reveal' ? view.result?.n : null;
  const [spelling, setSpelling] = useState<number | null | undefined>(null);
  useEffect(() => {
    if (key == null) return setSpelling(null);
    setSpelling(key);
    const timer = setTimeout(() => setSpelling(null), SPELL_MS);
    return () => clearTimeout(timer);
  }, [key]);
  return key != null && spelling === key;
}

const inkOf = (team: Team | null | undefined) => (team === 'blue' ? 3 : team === 'red' ? 2 : 1);

/** People who share a phone see each other's screens, so they have to be on one team. */
function SameTeam({ view, mine, send, busy }: Props) {
  const teams = new Set(mine.map((player) => view.teams[player.id]));
  if (view.mode === 'solo' || teams.size < 2 || !['teams', 'pick', 'reveal'].includes(view.phase)) return null;
  const moveAll = (team: Team) => mine.filter((player) => view.teams[player.id] !== team && player.id !== view.drawer).forEach((player) => send({ type: 'team', team }, player.id));
  return (
    <div className={styles.warning} role="alert">
      <p>
        <b>You share this phone but you’re on different teams.</b> The phone shows the secret word when one of you draws, so pick one team for all of you.
      </p>
      <div>
        {TEAMS.map((team) => (
          <button key={team} type="button" className={`${styles.secondary} ${teamClass(team)}`} disabled={busy} onClick={() => moveAll(team)}>
            All {TEAM_NAMES[team]}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Nobody types a guess: people shout, the artist says "yes!", and the game master taps whoever
 * said it first. If the game master has gone, the artist's phone gets this instead.
 * A second tap confirms, so a stray finger can't end the turn.
 */
function GotIt({ view, room, send, master, isMaster, busy }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const tell = (action: Record<string, unknown>) => (isMaster && master ? master(action) : send(action, view.drawer || undefined));
  const artist = room.players.find((player) => player.id === view.drawer)?.name || 'the artist';
  const steal = view.phase === 'steal';
  const side = steal ? otherTeam(view.turn) : view.turn;
  const callers = room.players.filter((player) => player.id !== view.drawer && (view.mode === 'solo' || view.teams[player.id] === side));
  const chosen = callers.find((player) => player.id === picked);
  if (chosen) {
    return (
      <div className={`${styles.gotIt} ${view.mode === 'solo' ? '' : teamClass(side)}`} role="group" aria-label="Confirm who got it">
        <button type="button" className={styles.primary} disabled={busy} onClick={() => tell({ type: 'heard', by: chosen.id })}>
          Yes, {chosen.name} got it
        </button>
        <button type="button" className={styles.secondary} onClick={() => setPicked(null)}>
          Not yet
        </button>
      </div>
    );
  }
  return (
    <div className={`${styles.gotIt} ${view.mode === 'solo' ? '' : teamClass(side)}`} role="group" aria-label="Who got it">
      <span>{steal ? 'Who stole it?' : 'Who shouted it first?'}</span>
      {isMaster && !view.word && <small>You’re the game master. When {artist} says “yes!”, tap who got it.</small>}
      <div className={styles.callers}>
        {callers.map((player) => (
          <button key={player.id} type="button" onClick={() => setPicked(player.id)}>
            <Mug player={player} />
            {player.name}
          </button>
        ))}
      </div>
      {steal && (
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => tell({ type: 'nobody' })}>
          Nobody got it
        </button>
      )}
    </div>
  );
}

function Teams({ view, room, me, send, busy }: Props) {
  const my = view.teams[me.id];
  return (
    <div className={styles.stack}>
      <h2 className={styles.heading}>Two teams. One pencil.</h2>
      <p className={styles.lead}>One of you draws a secret word. Your team shouts out guesses, and the artist taps whoever says it first. Too slow, and the other team can steal it.</p>
      <Lineups players={room.players} teams={view.teams} me={me.id} />
      <div className={styles.actions}>
        <button type="button" className={`${styles.secondary} ${teamClass(otherTeam(my))}`} disabled={busy} onClick={() => send({ type: 'team', team: otherTeam(my) })}>
          Switch {me.name} to {TEAM_NAMES[otherTeam(my)]}
        </button>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => send({ type: 'go' })}>
          Start drawing
        </button>
      </div>
    </div>
  );
}

function Pick({ view, room, send, busy, names, seconds }: Props & { names: Names; seconds: number }) {
  if (!view.choices) {
    return (
      <div className={styles.stack}>
        <p className={`${styles.banner} ${teamClass(view.turn)}`}>
          <b>{names(view.drawer)}</b> is choosing a word<span className={styles.thinking} aria-hidden="true" />
        </p>
        <Board code={room.code} sheet={null} live={false} word="?" cheerInk={inkOf(view.mode === 'solo' ? null : view.turn)} />
        <Scores view={view} players={room.players} />
      </div>
    );
  }
  return (
    <div className={styles.stack}>
      <h2 className={styles.heading}>{names(view.drawer)}, you’re drawing</h2>
      <p className={styles.lead}>Pick a word. Keep it secret. {seconds} seconds, or you get the first one.</p>
      <div className={styles.choices}>
        {view.choices.map((choice, i) => (
          <button key={choice.word} type="button" className={styles.choice} style={{ animationDelay: `${i * 90}ms` }} disabled={busy} onClick={() => send({ type: 'pick', index: i })}>
            <strong>{choice.word}</strong>
            <span>
              <Stars count={choice.stars} /> up to {choice.stars * 100 + 100} points
            </span>
          </button>
        ))}
      </div>
      {view.rerolls > 0 && (
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => send({ type: 'reroll' })}>
          Show me three different words
        </button>
      )}
    </div>
  );
}

export default function Phone(props: Props) {
  const { view, room, me, send, busy } = props;
  const solo = view.mode === 'solo';
  const names = namesFrom(room.players);
  const drawingHere = props.mine.some((player) => player.id === view.drawer);
  // The game master taps who got it. If they have gone, the artist does, so a turn never gets stuck.
  const picking = props.isMaster || (room.masterAway && drawingHere);
  const picker = room.masterAway ? names(view.drawer) : room.masterName || 'The game master';
  const seconds = useClock(room).secondsLeft(view.deadline ?? 0);
  const spelling = useSpelling(view);
  const [slide, setSlide] = useState(0);
  const [passed, setPassed] = useState(0);
  const my = view.teams[me.id];
  const result = view.result;
  const cheered = useRef(0);
  // The artist's phone slides the pad into view once, so the tools aren't off the bottom of the screen.
  const scrolled = useRef(false);
  useEffect(() => {
    if (view.phase !== 'draw') scrolled.current = false;
  }, [view.phase]);

  // The site's floating dots take the colour of the team that's up.
  useEffect(() => {
    tellDots({ type: 'tint', color: solo || view.phase === 'done' || view.phase === 'teams' ? null : `--team-${view.phase === 'steal' ? otherTeam(view.turn) : view.turn}` });
    return () => {
      tellDots({ type: 'tint', color: null });
    };
  }, [solo, view.phase, view.turn]);

  useEffect(() => {
    if (!result || !result.points || cheered.current === result.n || view.phase !== 'reveal') return;
    cheered.current = result.n;
    if (calm()) return;
    const mine = result.scorer ? result.scorer === my : result.by === me.id || result.drawer === me.id;
    tellDots({ type: 'burst', x: window.innerWidth / 2, y: window.innerHeight / 3, color: result.scorer ? `--team-${result.scorer}` : '--accent', strength: mine ? 1 : 0.4 });
  }, [result, my, me.id, view.phase]);

  // On a shared phone, the artist takes it before anything secret is shown.
  const secret = (view.phase === 'pick' && !!view.choices) || (view.phase === 'draw' && !!view.pen);
  let body: React.ReactNode;
  if (secret && props.mine.length > 1 && passed !== view.n) {
    body = (
      <div className={styles.stack}>
        <h2 className={styles.heading}>Pass the phone to {names(view.drawer)}</h2>
        <p className={styles.lead}>It’s {names(view.drawer)}’s turn to draw. Everyone else, eyes away: the secret word is next.</p>
        <button type="button" className={styles.primary} onClick={() => setPassed(view.n)}>
          I’m {names(view.drawer)}. Show me ({seconds})
        </button>
      </div>
    );
  } else if (view.phase === 'teams') body = <Teams {...props} />;
  else if (view.phase === 'pick') body = <Pick {...props} names={names} seconds={seconds} />;
  else if (view.phase === 'draw' && view.pen && view.sheet) {
    body = (
      <div className={styles.stack}>
        <div className={styles.secret} ref={(box) => {
            if (!box || scrolled.current) return;
            scrolled.current = true;
            box.scrollIntoView({ block: 'start', behavior: 'smooth' });
          }}>
          <strong>{view.word}</strong>
          <small>No letters, no numbers</small>
        </div>
        <Fuse seconds={seconds} of={view.drawFor / 1000} />
        <Pad key={view.sheet} code={room.code} pen={view.pen} sheet={view.sheet} onLost={() => undefined} />
        {picking ? <GotIt {...props} /> : <p className={styles.shout}>Say “yes!” when someone gets it. {picker} taps who it was.</p>}
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => send({ type: 'giveUp' })}>
          {solo ? 'I’m stuck. Skip this one.' : 'I’m stuck. Let the other team try.'}
        </button>
      </div>
    );
  } else if (view.phase === 'draw' || view.phase === 'steal') {
    const stealing = view.phase === 'steal';
    // Whether anyone on this phone is shouting guesses right now.
    const shouting = props.mine.some((player) => player.id !== view.drawer && (solo || view.teams[player.id] === (stealing ? otherTeam(view.turn) : view.turn)));
    const upNow = stealing ? otherTeam(view.turn) : view.turn;
    body = (
      <div className={styles.stack}>
        <p className={`${styles.banner} ${teamClass(upNow)}`}>
          {stealing ? (
            <>
              <b>Time’s up.</b> {TEAM_NAMES[upNow]} can steal it. Shout it out!
            </>
          ) : (
            <>
              <Mug player={room.players.find((player) => player.id === view.drawer)} />
              <b>{names(view.drawer)}</b> is drawing{solo ? '. First to get it scores.' : ` for ${TEAM_NAMES[view.turn]}`}
            </>
          )}
        </p>
        <Fuse seconds={seconds} of={stealing ? 20 : view.drawFor / 1000} />
        <Board code={room.code} sheet={view.sheet} live={!stealing} className={`${teamClass(upNow)} ${stealing ? styles.stealing : ''}`} />
        <div className={styles.wordRow}>
          <Blanks blanks={view.blanks} word={view.word} />
          {view.stars && <Stars count={view.stars} />}
        </div>
        <p className={`${styles.shout} ${shouting && !view.word ? styles.shoutNow : ''}`}>
            {view.word
              ? 'Shh. This phone has seen the answer.'
              : shouting
                ? stealing
                  ? `Shout it out! ${picker} taps whoever steals it.`
                  : `Shout it out! ${picker} taps whoever says it first.`
                : stealing
                  ? 'Fingers crossed they miss.'
                  : 'Shh. If they run out of time, you can shout it out and steal it.'}
        </p>
        {picking && <GotIt {...props} />}
      </div>
    );
  } else if (view.phase === 'reveal' && result) {
    body = (
      <div className={styles.stack}>
        <p className={`${styles.banner} ${teamClass(result.scorer)}`}>
          <b>{outcomeLine(result, solo)}</b>
          {result.points > 0 && <span className={styles.points}>+{result.points}</span>}
        </p>
        <Board code={room.code} sheet={result.sheet} live={false} word={spelling ? result.word : null} cheer={result.points ? result.n : 0} cheerInk={inkOf(result.scorer)} />
        <div className={`${styles.wordRow} ${teamClass(result.scorer)}`}>
          <Blanks blanks={view.blanks} word={result.word} />
        </div>
        <p className={styles.note}>
          Drawn by {result.drawerName}
          {solo && result.drawerPoints > 0 && <>, who gets <b>+{result.drawerPoints}</b> for drawing it</>}
        </p>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => send({ type: 'next' })}>
          {view.n >= view.total ? 'See the final score' : 'Next drawing'} ({seconds})
        </button>
        <Scores view={view} players={room.players} />
      </div>
    );
  } else {
    const shown = view.history.length ? view.history[slide % view.history.length] : null;
    body = (
      <div className={styles.stack}>
        <h2 className={`${styles.heading} ${styles.winner} ${teamClass(view.winner === 'tie' ? null : view.winner)}`}>{winnerLine(view, names)}</h2>
        <Scores view={view} players={room.players} lead />
        {shown && (
          <>
            <Board key={shown.sheet} code={room.code} sheet={shown.sheet} live={false} replay />
            <div className={styles.caption}>
              <button type="button" className={styles.tool} aria-label="Previous drawing" onClick={() => setSlide((n) => (n + view.history.length - 1) % view.history.length)}>
                &larr;
              </button>
              <p>
                <strong>{shown.word}</strong>
                <small>
                  by {shown.drawerName}. {outcomeLine(shown, solo)}.
                </small>
              </p>
              <button type="button" className={styles.tool} aria-label="Next drawing" onClick={() => setSlide((n) => n + 1)}>
                &rarr;
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  const showBar = view.phase !== 'teams' && view.phase !== 'done' && !(view.phase === 'draw' && view.pen);
  return (
    <div className={`${styles.game} ${teamClass(my)}`}>
      <SameTeam {...props} />
      {showBar && (
        <p className={styles.bar}>
          <span>
            Drawing {view.n} of {view.total}
          </span>
          <span className={styles.myTeam}>{solo ? `${me.name}: ${view.points[me.id] || 0}` : `${me.name}: ${TEAM_NAMES[my] || 'no team yet'}`}</span>
        </p>
      )}
      <div key={`${view.phase}${view.n}${!!view.choices}${!!view.pen}${passed === view.n}`} className={styles.scene}>
        {body}
      </div>
    </div>
  );
}
