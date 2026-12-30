'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './sketch.module.scss';
import { PhoneProps } from '../kit/types';
import { KitPlayer } from '../../../lib/games/kit/types';
import { calm, tellDots, useClock } from '../kit';
import { MAX_GUESS_LENGTH, Settings, TEAMS, TEAM_NAMES, Team, View, otherTeam } from '../../../lib/games/sketch/types';
import { Board } from './board';
import { Pad } from './pad';
import { Blanks, Feed, Fuse, Lineups, Mug, Names, Scores, Stars, namesFrom, outcomeLine, teamClass, winnerLine } from './parts';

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

/** Where people type what they think the drawing is. On a shared phone, `who` lists everyone who may guess. */
function GuessBox({ send, busy, label, placeholder, who, me }: { send: Props['send']; busy: boolean; label: string; placeholder: string; who: KitPlayer[]; me: KitPlayer }) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(me.id);
  const input = useRef<HTMLInputElement>(null);
  const as = who.find((player) => player.id === picked) || who.find((player) => player.id === me.id) || who[0];
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const guess = text.trim();
    if (!guess) return;
    setText('');
    input.current?.focus();
    if (!(await send({ type: 'guess', text: guess }, as.id))) setText((now) => now || guess);
  };
  return (
    <div className={styles.guessing}>
      {who.length > 1 && (
        <div className={styles.who} role="radiogroup" aria-label="Who is guessing">
          <span>Guessing:</span>
          {who.map((player) => (
            <button key={player.id} type="button" role="radio" aria-checked={player.id === as.id} className={player.id === as.id ? styles.chosen : undefined} onClick={() => setPicked(player.id)}>
              {player.name}
            </button>
          ))}
        </div>
      )}
      <form className={styles.guessBox} onSubmit={submit}>
        <input
          ref={input}
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={MAX_GUESS_LENGTH}
          placeholder={placeholder}
          aria-label={who.length > 1 ? `${as.name}'s guess` : label}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
        />
        <button type="submit" className={styles.primary} disabled={!text.trim() || busy}>
          Guess
        </button>
      </form>
    </div>
  );
}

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

/** For a teammate with no phone of their own, who called out the answer instead of typing it. */
function Heard({ view, room, send, busy }: Props) {
  const [open, setOpen] = useState(false);
  const team = room.players.filter((player) => (view.mode === 'solo' || view.teams[player.id] === view.turn) && player.id !== view.drawer);
  if (!open) {
    return (
      <button type="button" className={styles.secondary} onClick={() => setOpen(true)}>
        Someone said it out loud
      </button>
    );
  }
  return (
    <div className={styles.who} role="group" aria-label="Who said it">
      <span>Who got it?</span>
      {team.map((player) => (
        <button key={player.id} type="button" disabled={busy} onClick={() => send({ type: 'heard', by: player.id })}>
          {player.name}
        </button>
      ))}
      <button type="button" className={styles.cancel} onClick={() => setOpen(false)}>
        Nobody yet
      </button>
    </div>
  );
}

function Teams({ view, room, me, send, busy }: Props) {
  const my = view.teams[me.id];
  return (
    <div className={styles.stack}>
      <h2 className={styles.heading}>Two teams. One pencil.</h2>
      <p className={styles.lead}>One of you draws a secret word. Your team shouts it out by typing. Too slow, and the other team can steal it.</p>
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
        <Feed players={room.players} guesses={view.guesses} names={names} teams={view.teams} most={3} empty={solo ? 'Guesses show up here.' : 'Guesses from your team show up here.'} />
        <Heard {...props} />
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => send({ type: 'giveUp' })}>
          {solo ? 'I’m stuck. Skip this one.' : 'I’m stuck. Let the other team try.'}
        </button>
      </div>
    );
  } else if (view.phase === 'draw' || view.phase === 'steal') {
    const stealing = view.phase === 'steal';
    // Everyone on this phone who may guess now. A phone that has shown the answer can't guess at all.
    const who = view.word
      ? []
      : props.mine.filter((player) => solo ? player.id !== view.drawer : (stealing ? view.teams[player.id] !== view.turn && !view.stole.includes(player.id) : view.teams[player.id] === view.turn && player.id !== view.drawer));
    const guessing = who.length > 0;
    const upNow = stealing ? otherTeam(view.turn) : view.turn;
    body = (
      <div className={styles.stack}>
        <p className={`${styles.banner} ${teamClass(upNow)}`}>
          {stealing ? (
            <>
              <b>Time’s up.</b> {TEAM_NAMES[upNow]} can steal it: one guess each.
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
        {guessing ? (
          <GuessBox key={view.phase} send={send} busy={busy} me={me} who={who} label="Your guess" placeholder={stealing ? 'One guess to steal it' : 'What is it?'} />
        ) : (
          <p className={styles.note}>
            {view.word
              ? 'Shh. This phone has seen the answer.'
              : solo
                ? 'Watch closely.'
                : stealing
                ? my === view.turn
                  ? 'Fingers crossed they miss.'
                  : "You've used your guess."
                : 'Watch closely. If they run out of time, you get one guess to steal it.'}
          </p>
        )}
        <Feed players={room.players} guesses={view.guesses} names={names} teams={view.teams} most={5} />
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
