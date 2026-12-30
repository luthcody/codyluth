'use client';

import React, { useEffect, useRef, useState } from 'react';
import { FibsView, POINTS, RevealOption, RevealStep, revealTimeline } from '../../../lib/games/fibs/game';
import { Person } from '../../../lib/games/types';
import { calm } from '../kit';
import { useCounted, useElapsed } from './clock';
import styles from './fibs.module.scss';
import { Avatar, Booths, Clocked, Fuse, Letters, Photo, Stamp, ViewPlayer, cx, listNames, usePhotos } from './parts';
import Polygraph from './polygraph';
import { shower, sparks } from './sparks';

export type StageSize = 'full' | 'half' | 'quarter' | 'phone';

type Props = { view: FibsView; room: Clocked & { players?: { id: string; name: string; person?: Person | null }[] }; size: StageSize; me?: string };

/**
 * The part of Family Fibs that everyone watches together. A TV shows it all game long; a
 * phone shows it for the reveal and the final scores. It never gets anything secret.
 */
export default function Stage({ view, room, size, me }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const photo = usePhotos(room.players);
  const [jolt, setJolt] = useState(0);
  const inner = useRef<HTMLDivElement>(null);
  const subject = view.players.find((p) => p.id === view.subject) || null;
  const waitingOn = view.players.filter((p) => p.id !== view.subject && !p.away);
  const share = waitingOn.length ? waitingOn.filter((p) => p.done).length / waitingOn.length : 0;
  const [suspense, setSuspense] = useState(false);
  const nerves = { confess: 0.08 + share * 0.2, fib: 0.2 + share * 0.45, sort: 0.7, vote: 0.35 + share * 0.4, reveal: suspense ? 1 : 0.15, over: 0.1 }[
    view.phase
  ];

  /** A stamp landing: the needle jumps, the stage shakes, and ink flies from where it hit. */
  const slam = (target: Element | null, truth: boolean) => {
    setJolt((n) => n + 1);
    if (!calm()) {
      inner.current?.animate(
        [
          { transform: 'translate(0, 0)' },
          { transform: 'translate(-0.7%, 1%) rotate(-0.4deg)' },
          { transform: 'translate(0.6%, -0.8%) rotate(0.3deg)' },
          { transform: 'translate(-0.3%, 0.5%)' },
          { transform: 'translate(0.2%, -0.2%)' },
          { transform: 'none' },
        ],
        { duration: 420, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
      );
    }
    const frame = box.current?.getBoundingClientRect();
    const hit = target?.getBoundingClientRect();
    if (!frame || !hit) return;
    sparks(
      box.current,
      (hit.left + hit.width * 0.72 - frame.left) / frame.width,
      (hit.top + hit.height / 2 - frame.top) / frame.height,
      truth ? ['--accent', '--strong'] : ['--hot', '--strong'],
      truth ? 34 : 20,
      truth ? 1.4 : 1,
    );
  };

  useEffect(() => {
    if (view.phase !== 'over') return;
    const timer = setTimeout(() => shower(box.current, ['--accent', '--hot', '--strong']), 900);
    return () => clearTimeout(timer);
  }, [view.phase]);

  const tall = size === 'half' || size === 'phone';
  return (
    <div ref={box} className={styles.stage} data-size={size} data-shape={tall ? 'tall' : 'wide'} data-phase={view.phase}>
      <Polygraph className={styles.stageTrace} nerves={nerves} jolt={jolt} />
      <div ref={inner} className={styles.stageInner}>
        {view.phase !== 'over' && (
          <header className={styles.top}>
            <span className={styles.round}>
              {view.phase === 'confess' ? 'Before we start' : `Round ${view.round} of ${Math.max(view.rounds, view.round)}`}
            </span>
            {view.phase !== 'reveal' && view.phase !== 'sort' && <Fuse room={room} from={view.startedAt} until={view.deadline} />}
          </header>
        )}

        {view.phase === 'confess' && (
          <section className={styles.confess}>
            <div className={styles.headline}>
              <h2>
                <Letters text="Truth time" />
              </h2>
              <p>Everyone is answering one question about themselves. Honestly. Nobody else can see it yet.</p>
            </div>
            <Booths players={view.players} photo={photo} doneLabel="On record" me={me} />
          </section>
        )}

        {view.phase === 'fib' && subject && (
          <section key={view.round} className={styles.fibbing}>
            <Suspect player={subject} photo={photo} label="This one is about" />
            <div className={styles.ask}>
              <p className={styles.kicker}>Make up an answer that sounds real</p>
              <h2 className={styles.question} data-long={(view.question || '').length > 60 ? 'yes' : undefined}>
                {view.question}
              </h2>
            </div>
            <Booths players={view.players} photo={photo} doneLabel="Fib filed" skip={subject.id} me={me} />
          </section>
        )}

        {view.phase === 'sort' && subject && (
          <section key={view.round} className={styles.fibbing}>
            <Suspect player={subject} photo={photo} label="This one is about" />
            <div className={styles.ask}>
              <p className={cx(styles.kicker, styles.sorting)}>
                Shuffling the answers<i>.</i>
                <i>.</i>
                <i>.</i>
              </p>
              <h2 className={styles.question} data-long={(view.question || '').length > 60 ? 'yes' : undefined}>
                {view.question}
              </h2>
            </div>
            <Booths players={view.players} photo={photo} doneLabel="Fib filed" skip={subject.id} me={me} />
          </section>
        )}

        {(view.phase === 'vote' || view.phase === 'reveal') && view.options && (
          <Lineup key={view.round} view={view} room={room} photo={photo} subject={subject} me={me} roomy={size === 'phone'} onSlam={slam} onSuspense={setSuspense} />
        )}

        {view.phase === 'over' && <Finale view={view} photo={photo} me={me} />}
      </div>
    </div>
  );
}

function Suspect({ player, photo, label }: { player: ViewPlayer; photo: Photo; label: string }) {
  return (
    <div className={styles.suspect}>
      <span className={styles.spotlight} aria-hidden="true" />
      <Avatar player={player} person={photo(player)} className={styles.suspectFace} />
      <span className={styles.tag}>
        <small>{label}</small>
        <b>{player.name}</b>
      </span>
    </div>
  );
}

/** Where the reveal has got to, worked out from how long it has been running. */
function useReveal(view: FibsView, room: Clocked) {
  const elapsed = useElapsed(room, view.startedAt);
  const reveal = view.reveal;
  if (!reveal) return null;
  const { steps } = revealTimeline(reveal.options, reveal.last);
  const step: RevealStep = [...steps].reverse().find((s) => elapsed >= s.at) || steps[0];
  const into = elapsed - step.at;
  const stampedIds = new Set<string>();
  for (const s of steps) {
    if (s.kind === 'option' && elapsed >= s.at + s.stampAt) stampedIds.add(s.id);
  }
  const truth = reveal.options.find((o) => o.truth)!;
  // The fibs nobody fell for are settled along with the truth.
  if (stampedIds.has(truth.id) || step.kind === 'scores') reveal.options.forEach((o) => stampedIds.add(o.id));
  const focus = step.kind === 'option' ? step.id : null;
  const stamped = step.kind === 'option' && into >= step.stampAt;
  // Voters walk up to the answer they chose one at a time.
  const votersShown = step.kind === 'option' && !stamped ? Math.floor(Math.max(0, into - 500) / 450) : Infinity;
  return { step, focus, stamped, stampedIds, votersShown, truth, byId: new Map(reveal.options.map((o) => [o.id, o])) };
}

function Lineup({
  view,
  room,
  photo,
  subject,
  me,
  roomy,
  onSlam,
  onSuspense,
}: {
  view: FibsView;
  room: Clocked;
  photo: Photo;
  subject: ViewPlayer | null;
  me?: string;
  /** On a phone the list can be as long as it likes, so every answer gets a full line. */
  roomy: boolean;
  onSlam: (target: Element | null, truth: boolean) => void;
  onSuspense: (on: boolean) => void;
}) {
  const state = useReveal(view, room);
  const slips = useRef<HTMLOListElement>(null);
  const options = view.options!;
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name || 'Someone';
  const focus = state?.focus ?? null;
  const stamped = !!state?.stamped;

  // The moment a stamp lands.
  useEffect(() => {
    if (!focus || !stamped) return;
    const index = options.findIndex((o) => o.id === focus);
    onSlam(slips.current?.children[index] || null, state!.truth.id === focus);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per stamp
  }, [focus, stamped]);
  const tense = !!focus && !stamped;
  useEffect(() => {
    onSuspense(tense);
    return () => onSuspense(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tense]);

  const showScores = state?.step.kind === 'scores';
  return (
    <section className={styles.lineup} data-revealing={state ? 'yes' : undefined}>
      <div className={styles.askRow}>
        {subject && <Avatar player={subject} person={photo(subject)} className={styles.askFace} />}
        <h2 className={styles.askText}>{view.question}</h2>
      </div>

      <ol
        ref={slips}
        className={styles.slips}
        data-count={roomy ? 'few' : options.length > 8 ? 'lots' : options.length > 4 ? 'some' : 'few'}
        data-focused={focus ? 'yes' : undefined}
      >
        {options.map((option, i) => {
          const full = state?.byId.get(option.id);
          const known = !!full && state!.stampedIds.has(option.id);
          const voters = full && (known || focus === option.id) ? full.voters.slice(0, focus === option.id ? state!.votersShown : Infinity) : [];
          return (
            <li
              key={option.id}
              className={cx(
                styles.slip,
                focus === option.id && styles.slipFocus,
                focus === option.id && !stamped && styles.slipTense,
                known && (full!.truth ? styles.slipTrue : styles.slipFib),
              )}
              style={{ '--tilt': `${(((i * 37) % 5) - 2) * 0.45}deg`, animationDelay: `${i * 90}ms` } as React.CSSProperties}
            >
              <span className={styles.slipNumber}>{String(i + 1).padStart(2, '0')}</span>
              <span className={styles.slipText} data-long={option.text.length > 34 ? 'yes' : undefined}>
                {option.text}
              </span>
              {voters.length > 0 && (
                <span className={styles.voters}>
                  {voters.map((id) => (
                    <Avatar key={id} player={{ id, name: nameOf(id) }} person={photo({ id, name: nameOf(id) })} className={styles.voter} />
                  ))}
                </span>
              )}
              {known && (
                <>
                  <Stamp truth={full!.truth} small={focus !== option.id} />
                  <span className={styles.credit}>
                    {full!.truth ? 'The real answer' : full!.by.length ? `by ${listNames(full!.by.map(nameOf))}` : 'by the game'}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ol>

      {state ? (
        <p className={styles.caption} key={`${state.step.at}-${stamped}`} aria-live="polite">
          {caption(state, view, nameOf)}
        </p>
      ) : (
        <div className={styles.voteFoot}>
          <p className={styles.kicker}>Which one is true?</p>
          <Booths players={view.players} photo={photo} doneLabel="Voted" skip={view.subject} me={me} />
        </div>
      )}

      {showScores && <Scores view={view} photo={photo} me={me} />}
    </section>
  );
}

function caption(state: NonNullable<ReturnType<typeof useReveal>>, view: FibsView, nameOf: (id: string) => string) {
  const { step, stamped, byId } = state;
  if (step.kind === 'intro') return 'Votes are in. Let’s see who fell for what.';
  if (step.kind === 'scores') return '';
  const option = byId.get(step.id) as RevealOption;
  const count = option.voters.length;
  if (!stamped) {
    if (option.truth && !count) return 'Nobody picked this one...';
    return `${listNames(option.voters.map(nameOf))} ${count === 1 ? 'says' : 'say'} this is the truth...`;
  }
  if (option.truth) {
    const subject = nameOf(view.subject || '');
    return count
      ? `It’s true! ${POINTS.found} points each.`
      : `It’s true, and ${subject} fooled the whole room!`;
  }
  if (!option.by.length) return 'A fib planted by the game. No points for anyone.';
  return `A fib by ${listNames(option.by.map(nameOf))}! ${listNames(option.voters.map(nameOf))} fell for it. +${POINTS.fooled * count}`;
}

function Scores({ view, photo, me }: { view: FibsView; photo: Photo; me?: string }) {
  const gains = view.reveal?.gains || {};
  // First as it stood before this round, then with the new points.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 1500);
    return () => clearTimeout(timer);
  }, []);
  const scoreOf = (p: ViewPlayer) => (settled ? p.score : p.score - (gains[p.id] || 0));
  const ranked = [...view.players].sort((a, b) => scoreOf(b) - scoreOf(a));
  const top = Math.max(1, ...view.players.map((p) => p.score));
  const dense = view.players.length > 6;

  return (
    <div className={styles.scores} data-dense={dense ? 'yes' : undefined}>
      <h3>
        <Letters text={view.reveal?.last ? 'Final scores' : 'Scores'} />
      </h3>
      <ul style={{ height: `calc(var(--row) * ${view.players.length})` }}>
        {view.players.map((player) => (
          <li
            key={player.id}
            className={cx(styles.scoreRow, player.id === me && styles.scoreMe)}
            style={{ transform: `translateY(calc(var(--row) * ${ranked.indexOf(player)}))` }}
          >
            <Avatar player={player} person={photo(player)} />
            <span className={styles.scoreName}>{player.name}</span>
            <span className={styles.scoreBar}>
              <i style={{ transform: `scaleX(${scoreOf(player) / top})` }} />
            </span>
            <Points value={scoreOf(player)} />
            {!!gains[player.id] && <span className={cx(styles.gain, settled && styles.gainSpent)}>+{gains[player.id]}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Points({ value }: { value: number }) {
  return <b className={styles.points}>{useCounted(value).toLocaleString('en-US')}</b>;
}

function Finale({ view, photo, me }: { view: FibsView; photo: Photo; me?: string }) {
  const ranked = [...view.players].sort((a, b) => b.score - a.score);
  const best = ranked[0]?.score ?? 0;
  const winners = ranked.filter((p) => p.score === best);
  const podium = ranked.slice(0, 3);
  const rest = ranked.slice(3);
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name || 'Someone';
  const { fibber, hound } = view.awards || { fibber: null, hound: null };
  // Second place stands on the left, first in the middle.
  const places = [podium[1], podium[0], podium[2]].filter(Boolean);

  return (
    <section className={styles.finale}>
      <h2 className={styles.finaleTitle}>
        <Letters
          text={
            winners.length > 2
              ? `A ${winners.length}-way tie!`
              : winners.length === 2
                ? `${listNames(winners.map((p) => p.name))} tie!`
                : `${ranked[0]?.name || 'Nobody'} wins!`
          }
        />
      </h2>
      <ol className={styles.podium}>
        {places.map((player) => {
          const place = ranked.indexOf(player) + 1;
          return (
            <li key={player.id} className={cx(styles.place, player.id === me && styles.placeMe)} data-place={place}>
              <Avatar player={player} person={photo(player)} />
              <span className={styles.placeName}>{player.name}</span>
              <span className={styles.plinth}>
                <b>{place}</b>
                <Points value={player.score} />
              </span>
            </li>
          );
        })}
      </ol>
      <div className={styles.extras}>
        <ul className={styles.awards}>
          {fibber && (
            <li>
              <Stamp truth={false} small />
              <span>
                <small>Smoothest fibber</small>
                <b>{nameOf(fibber.id)}</b> fooled people {fibber.count} {fibber.count === 1 ? 'time' : 'times'}
              </span>
            </li>
          )}
          {hound && (
            <li>
              <Stamp truth small />
              <span>
                <small>Human lie detector</small>
                <b>{nameOf(hound.id)}</b> found the truth {hound.count} {hound.count === 1 ? 'time' : 'times'}
              </span>
            </li>
          )}
        </ul>
        {rest.length > 0 && (
          <ol className={styles.rest} start={4}>
            {rest.map((player) => (
              <li key={player.id} className={cx(player.id === me && styles.restMe)}>
                {player.name} <b>{player.score.toLocaleString('en-US')}</b>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
