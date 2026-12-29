'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './sketch.module.scss';
import { PhoneProps } from '../kit/types';
import { calm, tellDots, useClock } from '../kit';
import { MAX_GUESS_LENGTH, Settings, TEAMS, TEAM_NAMES, Team, View, otherTeam } from '../../../lib/games/sketch/types';
import { Board } from './board';
import { Pad } from './pad';
import { Blanks, Feed, Fuse, Names, Scores, Stars, namesFrom, outcomeLine, teamClass } from './parts';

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

/** Where people type what they think the drawing is. */
function GuessBox({ send, busy, label, placeholder }: { send: Props['send']; busy: boolean; label: string; placeholder: string }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const guess = text.trim();
    if (!guess) return;
    setText('');
    input.current?.focus();
    if (!(await send({ type: 'guess', text: guess }))) setText((now) => now || guess);
  };
  return (
    <form className={styles.guessBox} onSubmit={submit}>
      <input
        ref={input}
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={MAX_GUESS_LENGTH}
        placeholder={placeholder}
        aria-label={label}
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
  );
}

function Teams({ view, room, me, send, busy }: Props) {
  const my = view.teams[me.id];
  return (
    <div className={styles.stack}>
      <h2 className={styles.heading}>Two teams. One pencil.</h2>
      <p className={styles.lead}>One of you draws a secret word. Your team shouts it out by typing. Too slow, and the other team can steal it.</p>
      <div className={styles.lineups}>
        {TEAMS.map((team) => (
          <section key={team} className={`${styles.lineup} ${teamClass(team)}`}>
            <h3>{TEAM_NAMES[team]}</h3>
            <ul>
              {room.players
                .filter((player) => view.teams[player.id] === team)
                .map((player, i) => (
                  <li key={player.id} className={player.id === me.id ? styles.meChip : undefined} style={{ animationDelay: `${i * 60}ms` }}>
                    {player.name}
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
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

function Pick({ view, send, busy, names, seconds }: Props & { names: Names; seconds: number }) {
  if (!view.choices) {
    return (
      <div className={styles.stack}>
        <p className={`${styles.banner} ${teamClass(view.turn)}`}>
          <b>{names(view.drawer)}</b> is choosing a word<span className={styles.thinking} aria-hidden="true" />
        </p>
        <Board sheet={null} live={false} word="?" cheerInk={inkOf(view.turn)} />
        <Scores view={view} />
      </div>
    );
  }
  return (
    <div className={styles.stack}>
      <h2 className={styles.heading}>{names(view.drawer)}, you're drawing</h2>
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
  const names = namesFrom(room.players);
  const seconds = useClock(room).secondsLeft(view.deadline);
  const spelling = useSpelling(view);
  const [slide, setSlide] = useState(0);
  const my = view.teams[me.id];
  const result = view.result;
  const cheered = useRef(0);

  // The site's floating dots take the colour of the team that's up.
  useEffect(() => {
    tellDots({ type: 'tint', color: view.phase === 'done' || view.phase === 'teams' ? null : `--team-${view.phase === 'steal' ? otherTeam(view.turn) : view.turn}` });
    return () => {
      tellDots({ type: 'tint', color: null });
    };
  }, [view.phase, view.turn]);

  useEffect(() => {
    if (!result || !result.scorer || cheered.current === result.n || view.phase !== 'reveal') return;
    cheered.current = result.n;
    if (!calm()) tellDots({ type: 'burst', x: window.innerWidth / 2, y: window.innerHeight / 3, color: `--team-${result.scorer}`, strength: result.scorer === my ? 1 : 0.4 });
  }, [result, my, view.phase]);

  let body: React.ReactNode;
  if (view.phase === 'teams') body = <Teams {...props} />;
  else if (view.phase === 'pick') body = <Pick {...props} names={names} seconds={seconds} />;
  else if (view.phase === 'draw' && view.pen && view.sheet) {
    body = (
      <div className={styles.stack}>
        <div className={styles.secret}>
          <small>Draw this. No letters, no numbers.</small>
          <strong>{view.word}</strong>
        </div>
        <Fuse seconds={seconds} of={view.drawFor / 1000} />
        <Pad key={view.sheet} code={room.code} pen={view.pen} sheet={view.sheet} onLost={() => undefined} />
        <Feed guesses={view.guesses} names={names} teams={view.teams} most={3} empty="Guesses from your team show up here." />
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => send({ type: 'giveUp' })}>
          I'm stuck. Let the other team try.
        </button>
      </div>
    );
  } else if (view.phase === 'draw' || view.phase === 'steal') {
    const stealing = view.phase === 'steal';
    const guessing = stealing ? my !== view.turn && !view.stole.includes(me.id) : my === view.turn && me.id !== view.drawer;
    const upNow = stealing ? otherTeam(view.turn) : view.turn;
    body = (
      <div className={styles.stack}>
        <p className={`${styles.banner} ${teamClass(upNow)}`}>
          {stealing ? (
            <>
              <b>Time's up.</b> {TEAM_NAMES[upNow]} can steal it: one guess each.
            </>
          ) : (
            <>
              <b>{names(view.drawer)}</b> is drawing for {TEAM_NAMES[view.turn]}
            </>
          )}
        </p>
        <Fuse seconds={seconds} of={stealing ? 20 : view.drawFor / 1000} />
        <Board sheet={view.sheet} live={!stealing} className={stealing ? styles.stealing : ''} />
        <div className={styles.wordRow}>
          <Blanks blanks={view.blanks} word={view.word} />
          {view.stars && <Stars count={view.stars} />}
        </div>
        {guessing ? (
          <GuessBox send={send} busy={busy} label="Your guess" placeholder={stealing ? 'One guess to steal it' : 'What is it?'} />
        ) : (
          <p className={styles.note}>
            {me.id === view.drawer || view.word
              ? 'Shh. You know the answer.'
              : stealing
                ? my === view.turn
                  ? 'Fingers crossed they miss.'
                  : "You've used your guess."
                : 'Watch closely. If they run out of time, you get one guess to steal it.'}
          </p>
        )}
        <Feed guesses={view.guesses} names={names} teams={view.teams} most={5} />
      </div>
    );
  } else if (view.phase === 'reveal' && result) {
    body = (
      <div className={styles.stack}>
        <p className={`${styles.banner} ${teamClass(result.scorer)}`}>
          <b>{outcomeLine(result)}</b>
          {result.points > 0 && <span className={styles.points}>+{result.points}</span>}
        </p>
        <Board sheet={result.sheet} live={false} word={spelling ? result.word : null} cheer={result.scorer ? result.n : 0} cheerInk={inkOf(result.scorer)} />
        <div className={`${styles.wordRow} ${teamClass(result.scorer)}`}>
          <Blanks blanks={view.blanks} word={result.word} />
        </div>
        <p className={styles.note}>Drawn by {result.drawerName}</p>
        <Scores view={view} />
        <button type="button" className={styles.primary} disabled={busy} onClick={() => send({ type: 'next' })}>
          {view.n >= view.total ? 'See the final score' : 'Next drawing'} ({seconds})
        </button>
      </div>
    );
  } else {
    const shown = view.history.length ? view.history[slide % view.history.length] : null;
    body = (
      <div className={styles.stack}>
        <h2 className={`${styles.heading} ${styles.winner} ${teamClass(view.winner === 'tie' ? null : view.winner)}`}>
          {view.winner === 'tie' ? "It's a tie!" : `${TEAM_NAMES[view.winner || 'blue']} wins!`}
        </h2>
        <Scores view={view} lead />
        {shown && (
          <>
            <Board key={shown.sheet} sheet={shown.sheet} live={false} replay />
            <div className={styles.caption}>
              <button type="button" className={styles.tool} aria-label="Previous drawing" onClick={() => setSlide((n) => (n + view.history.length - 1) % view.history.length)}>
                &larr;
              </button>
              <p>
                <strong>{shown.word}</strong>
                <small>
                  by {shown.drawerName}. {outcomeLine(shown)}.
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

  const showBar = view.phase !== 'teams' && view.phase !== 'done';
  return (
    <div className={`${styles.game} ${teamClass(my)}`}>
      {showBar && (
        <p className={styles.bar}>
          <span>
            Drawing {view.n} of {view.total}
          </span>
          <span className={styles.myTeam}>
            {me.name}: {TEAM_NAMES[my] || 'no team yet'}
          </span>
        </p>
      )}
      <div key={`${view.phase}${view.n}${!!view.choices}${!!view.pen}`} className={styles.scene}>
        {body}
      </div>
    </div>
  );
}
