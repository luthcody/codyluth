import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Person, RoomView, Team, otherTeam } from '../../../lib/games/types';
import { burst, calm, confetti, tellDots } from './effects';
import Face from './face';
import { TEAM_NAMES, captainName } from './parts';
import styles from './show.module.scss';

/** A big moment, shown over the game. They play one at a time, in the order they happened. */
export type Moment =
  | { kind: 'deal'; person?: Person; people: Person[]; team: Team }
  | { kind: 'answer'; yes: boolean; text: string; team: Team }
  | { kind: 'turn'; team: Team; mine: boolean; captain: string; iAsk: boolean; shared: boolean; lockedIn?: boolean; afterDeal?: boolean }
  | { kind: 'guess'; by: string; name: string; person?: Person; correct: boolean; team: Team }
  | { kind: 'over'; won: boolean; team: Team };

const LENGTH_MS: Record<Moment['kind'], number> = { deal: 4300, answer: 1500, turn: 1900, guess: 3900, over: 0 };
const DEALING_MS = 1700; // the banner waits for the cards to land
const CALM_LENGTH_MS: Record<Moment['kind'], number> = { deal: 2600, answer: 1300, turn: 1500, guess: 2600, over: 0 };

/**
 * Works out what happened between two updates. An update can hold several moves.
 * A TV is `watching`: it sees every moment without being on a team, and never knows who was dealt.
 */
export function momentsBetween(before: RoomView, after: RoomView, watching = false): Moment[] {
  const me = after.me;
  if ((!me && !watching) || after.phase === 'lobby') return [];
  const playing = after.phase !== 'over';
  const find = (id: string | null) => after.board.find((p) => p.id === id);
  const turn = {
    kind: 'turn' as const,
    team: after.turn,
    mine: after.turn === me?.team,
    captain: captainName(after, after.turn),
    iAsk: !!me && after.captains[after.turn] === me.id,
    shared: after.mine.length > 1,
  };
  const boardOf = (room: RoomView) => room.board.map((p) => p.id).join();

  const newGame = boardOf(before) !== boardOf(after) || (before.phase === 'over' && playing);
  if (newGame || (!before.me && !watching)) {
    const person = find(after.mySecret);
    if (!playing || (!person && !watching)) return [];
    return [
      { kind: 'deal', person, people: after.board, team: me ? me.team : after.turn },
      { ...turn, afterDeal: true },
    ];
  }

  const moments: Moment[] = [];
  after.log.forEach((entry, i) => {
    const old = before.log[i];
    if (entry.kind === 'guess') {
      if (old) return;
      const person = after.board.find((p) => p.name === entry.personName);
      moments.push({ kind: 'guess', by: entry.by, name: entry.personName, person, correct: entry.correct, team: entry.team });
    } else if (entry.answer && (old?.kind !== 'question' || old.answer !== entry.answer)) {
      moments.push({ kind: 'answer', yes: entry.answer === 'yes', text: entry.text, team: entry.team });
    }
  });
  if (!playing) {
    if (before.phase !== 'over') moments.push({ kind: 'over', won: watching || after.winner === me?.team, team: after.winner! });
  } else if (after.turn !== before.turn) moments.push({ ...turn, lockedIn: after.log[after.log.length - 1]?.kind === 'question' });
  // After a gap, such as a locked phone, only the latest news is worth replaying.
  return moments.slice(-3);
}

/** Watches the game and queues its big moments. `onDone` runs as each one finishes. */
export function useMoments(room: RoomView | null, onDone: (moment: Moment) => void, watching = false) {
  const [queue, setQueue] = useState<Moment[]>([]);
  const before = useRef<RoomView | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (!room) return;
    const previous = before.current;
    before.current = room;
    if (!previous || previous.version === room.version) return;
    if (room.phase === 'lobby') return setQueue([]);
    const next = momentsBetween(previous, room, watching);
    if (next.length) setQueue((now) => (next[0].kind === 'deal' ? next : [...now, ...next]));
  }, [room, watching]);

  const current = queue[0] || null;
  const finish = useCallback((moment: Moment) => {
    setQueue((now) => (now[0] === moment ? now.slice(1) : now));
    done.current(moment);
  }, []);

  useEffect(() => {
    if (!current) return;
    const wait = current.kind === 'turn' && current.afterDeal && !calm() ? DEALING_MS : 0;
    const timer = setTimeout(() => finish(current), wait + (calm() ? CALM_LENGTH_MS : LENGTH_MS)[current.kind]);
    return () => clearTimeout(timer);
  }, [current, finish]);

  return { moment: current, skip: finish };
}

const teamColor = (team: Team) => `--team-${team}`;
const middle = () => [window.innerWidth / 2, window.innerHeight / 2] as const;

/** Draws the current moment. The status panel says the same things in words, so this is hidden from screen readers. */
export function Show({
  moment,
  skip,
  big = false,
  into,
}: {
  moment: Moment | null;
  skip: (moment: Moment) => void;
  big?: boolean;
  /** Where to draw it. The TV gives each game its own part of the screen. */
  into?: Element | null;
}) {
  if (!moment || moment.kind === 'over') return null;
  // In the body unless told otherwise, so nothing on the page can clip it or shift it.
  return createPortal(<Stage moment={moment} skip={skip} big={big} />, into || document.body);
}

function Stage({
  moment,
  skip,
  big,
}: {
  moment: Exclude<Moment, { kind: 'over' }>;
  skip: (moment: Moment) => void;
  big: boolean;
}) {
  const team = `${styles[moment.team]} ${big ? styles.big : ''}`;
  if (moment.kind === 'deal')
    return (
      <div className={`${styles.stage} ${styles.solid} ${team}`} onClick={() => skip(moment)} aria-hidden="true">
        <Deal moment={moment} />
      </div>
    );
  if (moment.kind === 'guess')
    return (
      <div className={`${styles.stage} ${styles.solid} ${team}`} aria-hidden="true">
        <Guess moment={moment} />
      </div>
    );
  if (moment.kind === 'answer')
    return (
      <div className={`${styles.stage} ${big ? styles.big : ''}`} aria-hidden="true">
        <Answer moment={moment} />
      </div>
    );
  return (
    <div className={`${styles.stage} ${team}`} aria-hidden="true">
      <div className={styles.banner} style={{ animationDelay: `${moment.afterDeal ? DEALING_MS : 0}ms` }}>
        <span>
          {moment.lockedIn && <small>{TEAM_NAMES[otherTeam(moment.team)]} locked in</small>}
          {moment.iAsk && !moment.shared
            ? "You're the captain!"
            : moment.mine
              ? 'Your turn!'
              : `${TEAM_NAMES[moment.team]}'s turn`}
          {(!moment.iAsk || moment.shared) && <small>{moment.captain} is the captain</small>}
        </span>
      </div>
    </div>
  );
}

const ROLL_STEPS = 16;

/** Runs through the faces, slowing down, and stops on the team's own person. On a TV it stops on a question mark. */
function Deal({ moment }: { moment: Extract<Moment, { kind: 'deal' }> }) {
  const [step, setStep] = useState(0);
  const landed = step >= ROLL_STEPS;
  const { person, people, team } = moment;

  useEffect(() => {
    if (calm()) return setStep(ROLL_STEPS);
    if (landed) {
      const [x, y] = middle();
      burst(x, y, [teamColor(team), '--accent', '--strong'], 50, 620);
      tellDots({ type: 'burst', x, y, color: teamColor(team), strength: 0.6 });
      return;
    }
    const timer = setTimeout(() => setStep(step + 1), 55 + step * step * 0.9);
    return () => clearTimeout(timer);
  }, [step, landed, team]);

  const others = people.filter((p) => p.id !== person?.id);
  const shown = landed ? person : others[step % others.length];
  return (
    <>
      <p className={styles.kicker}>{person ? <>Your team&apos;s secret person is</> : 'Dealing the secret people'}</p>
      <div className={`${styles.bigCard} ${landed ? styles.landed : styles.rolling}`}>
        {shown ? <Face key={shown.id} person={shown} /> : <span className={styles.mystery}>?</span>}
        <strong>{landed && person ? person.name : '???'}</strong>
      </div>
      <p className={`${styles.kicker} ${landed ? '' : styles.unseen}`}>{person ? 'Keep it quiet!' : 'Check your phones!'}</p>
    </>
  );
}

function Guess({ moment }: { moment: Extract<Moment, { kind: 'guess' }> }) {
  const [revealed, setRevealed] = useState(false);
  const { correct, team, person, name, by } = moment;

  useEffect(() => {
    const timer = setTimeout(() => setRevealed(true), calm() ? 600 : 2000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!revealed || !correct) return;
    const [x, y] = middle();
    burst(x, y, [teamColor(team), '--accent', '--hot'], 70, 800);
    tellDots({ type: 'burst', x, y, color: teamColor(team), strength: 1 });
  }, [revealed, correct, team]);

  return (
    <>
      <p className={styles.kicker}>{by} guesses...</p>
      <div className={`${styles.bigCard} ${!revealed ? styles.suspense : correct ? styles.landed : styles.toppled}`}>
        {person && <Face person={person} />}
        <strong>{name}</strong>
      </div>
      <p className={`${styles.verdict} ${revealed ? styles.stamped : styles.unseen}`}>{correct ? 'Yes!' : 'Nope!'}</p>
    </>
  );
}

function Answer({ moment }: { moment: Extract<Moment, { kind: 'answer' }> }) {
  const { yes, text } = moment;
  useEffect(() => {
    const [x, y] = middle();
    const colors = yes ? ['--accent', '--strong'] : ['--hot', '--strong'];
    const timer = setTimeout(() => {
      burst(x, y, colors, 36, 560);
      tellDots({ type: 'burst', x, y, color: colors[0], strength: 0.4 });
    }, 180);
    return () => clearTimeout(timer);
  }, [yes]);
  return (
    <div className={`${styles.stamp} ${yes ? styles.yes : styles.no}`}>
      {text && <span>{text}</span>}
      <strong>{yes ? 'Yes!' : 'No!'}</strong>
    </div>
  );
}

/** Keeps confetti coming for a few seconds. Returns a function that stops it. */
export function celebrate(team: Team) {
  const colors = [teamColor(team), '--accent', '--hot', '--strong'];
  confetti(colors, 90);
  const timers = [700, 1500, 2500].map((delay) => setTimeout(() => confetti(colors, 50), delay));
  return () => timers.forEach(clearTimeout);
}
