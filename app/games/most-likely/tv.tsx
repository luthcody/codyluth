'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Settings, View } from '../../../lib/games/most-likely/types';
import { TvProps, tellDots } from '../kit';
import { Layer } from './fx';
import { listNames, useChange, useGameNow, useLayer, useReveal } from './hooks';
import { Crown, Medal, Ring, Words, initial, join } from './parts';
import styles from './tv.module.scss';

type Props = TvProps<View, Settings>;
type ScreenProps = Props & { now: number; layer: React.MutableRefObject<Layer | null> };

const SPARKS = ['--spot', '--hot', '--accent', '--strong'];
const AWARD_MS = 6500;

/** Smaller type for longer questions, so any of them fits. In --u. */
const questionSize = (text: string, half: boolean) => {
  const base = text.length <= 16 ? 7 : text.length <= 28 ? 5.8 : text.length <= 44 ? 4.7 : text.length <= 64 ? 3.9 : 3.3;
  return half ? base * 1.25 : base;
};

/**
 * The screen for the whole room. It gets nothing secret: while people vote it only knows
 * who has voted, never who for.
 */
export default function Tv(props: Props) {
  const { view, room, size } = props;
  const now = useGameNow(room, 150);
  const { host, layer } = useLayer<HTMLDivElement>(() => (host.current?.offsetWidth || 1000) / 100);
  const screen = { ...props, now, layer };

  return (
    <div ref={host} className={join(styles.tv, styles[size])} data-size={size}>
      <span className={styles.glow} aria-hidden="true" />
      {view.phase === 'intro' && (
        <div className={styles.reveal}>
          <div className={styles.stage}>
            <div className={styles.drumming} role="status">
              <span className={styles.orb} aria-hidden="true">
                {Array.from({ length: 12 }, (_, i) => (
                  <i key={i} style={{ '--i': i } as React.CSSProperties} />
                ))}
              </span>
              <strong>
                <Words text="Who's most likely to" end="..." />
              </strong>
            </div>
          </div>
        </div>
      )}
      {view.phase === 'ask' && <Ask key={view.round} {...screen} />}
      {view.phase === 'reveal' && <Reveal key={view.round} {...screen} />}
      {view.phase === 'awards' && <Awards {...screen} />}
    </div>
  );
}

function Progress({ view }: { view: View }) {
  return (
    <p className={styles.progress}>
      Question {view.round} of {view.rounds}
      <span aria-hidden="true">
        {Array.from({ length: view.rounds }, (_, i) => (
          <i key={i} className={i < view.round - 1 ? styles.pipDone : i === view.round - 1 ? styles.pipNow : undefined} />
        ))}
      </span>
    </p>
  );
}

/**
 * How many faces go on each line, and how big they are in --u. On the tall half screen
 * they wrap onto several lines. They're smaller during the count, to leave room for the votes.
 */
function rowStyle(count: number, half: boolean, counting = false) {
  const lines = half && count > 5 ? 2 : 1;
  const per = Math.ceil(count / lines);
  const face = half
    ? Math.min(90 / per - 3, counting ? 50 / lines - 12 : 36 / lines - 5)
    : Math.min(counting ? 6.4 : 8, 92 / per - 1.4);
  return { '--per': per, '--face': face } as React.CSSProperties;
}

// ---- voting

function Ask({ view, room, size, now, layer }: ScreenProps) {
  const half = size === 'half';
  const left = view.deadline === null ? null : Math.max(0, view.deadline - now);
  const seconds = left === null ? null : Math.ceil(left / 1000);
  const hurry = seconds !== null && seconds <= 5;
  const booth = useRef<HTMLDivElement>(null);
  const chips = useRef(new Map<string, HTMLLIElement>());
  const here = room.players.filter((p) => p.online || view.voted.includes(p.id));
  const text = view.question?.text || '';

  // Each new vote leaves its owner's name as a spark and drops into the ballot ring.
  useChange(view.voted, (before) => {
    view.voted
      .filter((id) => !before.includes(id))
      .forEach((id, i) => {
        const chip = chips.current.get(id);
        if (!chip || !booth.current) return;
        layer.current?.fly(chip, booth.current, '--hot', { delay: i * 120, duration: 700, size: 1.6 }).then(() => {
          if (booth.current) layer.current?.burst(booth.current, SPARKS, 10, 16);
        });
      });
  });

  return (
    <div className={styles.ask}>
      <div className={styles.prompt}>
        <Progress view={view} />
        <h2 style={{ fontSize: `calc(var(--u) * ${questionSize(text, half)})` }}>
          <small>Who&apos;s most likely to</small>
          <Words text={text} />
        </h2>
        {view.question?.by && <p className={styles.by}>Asked by {view.question.by}</p>}
      </div>

      <div className={styles.side}>
        <div ref={booth} className={join(styles.booth, hurry && styles.hurry)}>
          <Ring className={styles.clock} fraction={left === null ? 0 : left / (view.seconds * 1000)} urgent={hurry}>
            <strong key={seconds}>{seconds ?? '∞'}</strong>
          </Ring>
          <span className={styles.swarm} aria-hidden="true">
            {view.voted.map((id, i) => (
              <i key={id} style={{ '--turn': `${(i / Math.max(1, view.voted.length)) * 360}deg` } as React.CSSProperties} />
            ))}
          </span>
        </div>
        <div>
          <p className={styles.count} role="status">
            <strong>{view.voted.length}</strong> of {here.length} votes in
          </p>
          <p className={styles.secret}>Vote on your phone. Nobody sees it until the reveal.</p>
        </div>
      </div>

      <ul className={styles.crowd} aria-label="Who has voted">
        {room.players.map((player) => {
          const done = view.voted.includes(player.id);
          return (
            <li
              key={player.id}
              ref={(element) => {
                if (element) chips.current.set(player.id, element);
                else chips.current.delete(player.id);
              }}
              className={join(done && styles.voted, !player.online && !done && styles.away)}
            >
              <i aria-hidden="true">{done ? '✓' : ''}</i>
              {player.name}
            </li>
          );
        })}
      </ul>

      <ul className={styles.row} style={rowStyle(view.lineup.length, half)}>
        {view.lineup.map((person, i) => (
          <li key={person.id} style={{ '--i': i } as React.CSSProperties}>
            <Medal person={person} className={styles.face} />
            <span className={styles.name}>{person.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- the reveal

function Reveal({ view, size, now, layer }: ScreenProps) {
  const half = size === 'half';
  const result = view.result!;
  const { step, counts, landed } = useReveal(view, now);
  const crowned = step === 'crown';
  const winners = view.lineup.filter((p) => result.winners.includes(p.id));
  const orb = useRef<HTMLSpanElement>(null);
  const towers = useRef(new Map<string, HTMLElement>());
  const hero = useRef<HTMLDivElement>(null);
  const text = result.question.text;

  // Votes fly from the ball to whoever they were for, one at a time.
  useChange(landed.length, (before) => {
    landed.slice(before).forEach((vote) => {
      const tower = towers.current.get(vote.personId);
      if (orb.current && tower) layer.current?.fly(orb.current, tower, '--hot', { duration: 460, size: 1.8 });
    });
  });

  useChange(step, () => {
    if (step === 'count' && orb.current) layer.current?.burst(orb.current, SPARKS, 36, 30);
    if (step !== 'crown') return;
    if (hero.current) layer.current?.burst(hero.current, SPARKS, 50, 40);
    layer.current?.confetti(SPARKS, 110);
    const box = hero.current?.getBoundingClientRect();
    if (box) tellDots({ type: 'burst', x: box.left + box.width / 2, y: box.top + box.height / 2, strength: 1 });
  });

  return (
    <div className={join(styles.reveal, styles[step])}>
      <h2 className={styles.asked}>
        <small>Who&apos;s most likely to</small> {text}?
      </h2>

      <div className={styles.stage}>
        {crowned ? (
          <div ref={hero} className={join(styles.hero, winners.length > 1 && styles.tie)} role="status">
            <div className={styles.heroFaces}>
              <span className={styles.rays} aria-hidden="true" />
              {winners.slice(0, 4).map((person) => (
                <Medal key={person.id} person={person} className={styles.heroFace}>
                  <Crown className={styles.heroCrown} />
                </Medal>
              ))}
            </div>
            <div className={styles.heroText}>
              <p className={styles.heroName} style={{ fontSize: `calc(var(--u) * ${winners.length > 2 ? 3.6 : winners.length > 1 ? 4.6 : 6.4})` }}>
                {listNames(winners.map((p) => p.name))}
              </p>
              <p className={styles.sash} style={{ fontSize: `calc(var(--u) * ${Math.min(2.6, questionSize(text, half) * 0.5)})` }}>
                {winners.length > 1 ? 'A tie! Most likely to ' : 'Most likely to '}
                {text}
              </p>
              <p className={styles.heroVotes}>
                {result.tally[0].count} of {result.votes} {result.votes === 1 ? 'vote' : 'votes'}
                {winners.length > 1 ? ' each' : ''}
              </p>
            </div>
          </div>
        ) : (
          <div className={styles.drumming} role="status">
            <span ref={orb} className={styles.orb} aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} style={{ '--i': i } as React.CSSProperties} />
              ))}
            </span>
            <strong>{step === 'drum' ? 'The votes are in' : 'Counting'}</strong>
          </div>
        )}
      </div>

      <ul className={join(styles.row, styles.counting)} style={rowStyle(view.lineup.length, half, true)}>
        {view.lineup.map((person) => {
          const count = counts[person.id] || 0;
          const votes = landed.filter((vote) => vote.personId === person.id);
          const won = crowned && result.winners.includes(person.id);
          return (
            <li key={person.id} className={join(won && styles.won, (crowned ? !won : step === 'count' && !count) && styles.faded)}>
              <span
                className={styles.tower}
                ref={(element) => {
                  if (element) towers.current.set(person.id, element);
                  else towers.current.delete(person.id);
                }}
              >
                {votes.map((vote, i) => (
                  <i key={i}>{vote.voter && initial(vote.voter.name)}</i>
                ))}
              </span>
              <span className={styles.number} key={count}>
                {step !== 'drum' && count > 0 ? count : ''}
              </span>
              <Medal person={person} className={styles.face} />
              <span className={styles.name}>{person.name}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---- the end

function Awards({ view, room, layer }: ScreenProps) {
  const [shown, setShown] = useState(0);
  const awards = view.awards;
  const award = awards[shown % Math.max(1, awards.length)];
  const person = (id?: string) => (view.people || view.lineup).find((p) => p.id === id);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (awards.length < 2) return;
    const timer = setInterval(() => setShown((n) => n + 1), AWARD_MS);
    return () => clearInterval(timer);
  }, [awards.length]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (card.current) layer.current?.burst(card.current, SPARKS, 36, 36);
      if (shown < awards.length) layer.current?.confetti(SPARKS, shown ? 50 : 120);
    }, 500);
    return () => clearTimeout(timer);
  }, [shown, awards.length, layer]);

  const ranked = (view.people || view.lineup)
    .map((p) => ({ person: p, crowns: view.crowns[p.id] || 0 }))
    .filter((row) => row.crowns > 0)
    .sort((a, b) => b.crowns - a.crowns)
    .slice(0, 6);
  const most = Math.max(1, ...ranked.map((row) => row.crowns));
  const winner = person(award?.personId);
  const players = room.players
    .map((p) => ({ name: p.name, score: view.scores[p.id] || 0 }))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  return (
    <div className={styles.awards}>
      <div className={styles.podium}>
        <p className={styles.progress}>And the awards go to</p>
        {award && (
          <div ref={card} key={shown} className={styles.award} role="status">
            {winner ? (
              <Medal person={winner} className={styles.awardFace}>
                <span className={styles.rays} aria-hidden="true" />
                <Crown className={styles.heroCrown} />
              </Medal>
            ) : (
              <span className={styles.awardInitial} aria-hidden="true">
                {initial(award.playerName || '')}
              </span>
            )}
            <div>
              <h2>{award.title}</h2>
              <p>{award.detail}</p>
            </div>
          </div>
        )}
        {awards.length > 1 && (
          <p className={styles.steps} aria-hidden="true">
            {awards.map((_, i) => (
              <i key={i} className={i === shown % awards.length ? styles.pipNow : undefined} />
            ))}
          </p>
        )}
      </div>

      <div className={styles.wall}>
        <h3>Titles won</h3>
        <ul>
          {ranked.map(({ person: p, crowns }, i) => (
            <li key={p.id} style={{ '--i': i, '--share': crowns / most } as React.CSSProperties}>
              <Medal person={p} className={styles.wallFace} />
              <span className={styles.wallName}>
                {p.name}
                <small>
                  {view.history
                    .filter((r) => r.winners.includes(p.id))
                    .map((r) => r.question.text)
                    .join(' · ')}
                </small>
              </span>
              <b>{crowns}</b>
              <i aria-hidden="true" />
            </li>
          ))}
        </ul>
        {players.length > 0 && (
          <p className={styles.minds}>
            Voted with the room most: <strong>{players.map((p) => `${p.name} ${p.score}`).join(', ')}</strong>
          </p>
        )}
      </div>
    </div>
  );
}
