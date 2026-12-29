'use client';

import React, { useEffect, useRef, useState } from 'react';
import { KitPlayer } from '../../../lib/games/kit/types';
import { MAX_WRITE_INS_EACH, Settings, View } from '../../../lib/games/most-likely/types';
import { PhoneProps, calm, tellDots } from '../kit';
import { Layer } from './fx';
import { listNames, nameOf, useChange, useGameNow, useLayer, useReveal } from './hooks';
import { Crown, Medal, Ring, Words, initial, join } from './parts';
import styles from './phone.module.scss';

type Props = PhoneProps<View, Settings>;
type ScreenProps = Props & { now: number; layer: React.MutableRefObject<Layer | null> };

const SPARKS = ['--spot', '--hot', '--accent', '--strong'];
const buzz = (pattern: number | number[]) => {
  if (!calm()) navigator.vibrate?.(pattern);
};

/** The phone screen: vote in secret, watch the count, collect the awards. */
export default function Phone(props: Props) {
  const { view, room } = props;
  const now = useGameNow(room);
  const { host, layer } = useLayer<HTMLDivElement>(() => 10);

  // The site's background dots lean towards this game's gold while it's on.
  useEffect(() => {
    const spot = host.current && getComputedStyle(host.current).getPropertyValue('--spot').trim();
    tellDots({ type: 'tint', color: spot || null });
    return () => {
      tellDots({ type: 'tint', color: null });
    };
  }, [host]);

  // Each question starts at the top, where the question is.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view.round, view.phase === 'awards']);

  const screen = { ...props, now, layer };
  return (
    <div ref={host} className={styles.screen}>
      {view.phase === 'ask' && <Ask key={view.round} {...screen} />}
      {view.phase === 'reveal' && <Reveal key={view.round} {...screen} />}
      {view.phase === 'awards' && <Awards {...screen} />}
      {view.phase !== 'awards' && <WriteIn {...screen} />}
    </div>
  );
}

function Progress({ view }: { view: View }) {
  return (
    <p className={styles.progress}>
      <span>
        Question {view.round} of {view.rounds}
      </span>
      <span className={styles.pips} aria-hidden="true">
        {Array.from({ length: view.rounds }, (_, i) => (
          <i key={i} className={i < view.round - 1 ? styles.pipDone : i === view.round - 1 ? styles.pipNow : undefined} />
        ))}
      </span>
    </p>
  );
}

function Question({ view }: { view: View }) {
  return (
    <h2 className={styles.question}>
      <small>Who&apos;s most likely to</small>
      <Words text={view.question?.text || ''} />
      {view.question?.by && <em>Asked by {view.question.by}</em>}
    </h2>
  );
}

// ---- voting

function Ask({ view, room, me, mine, send, now, layer }: ScreenProps) {
  // Show the pick the moment it's tapped. The server's answer replaces it.
  const [tapped, setTapped] = useState<{ player: string; person: string } | null>(null);
  const picked = (tapped?.player === me.id ? tapped.person : null) ?? view.myVotes[me.id] ?? null;
  const left = view.deadline === null ? null : Math.max(0, view.deadline - now);
  const seconds = left === null ? null : Math.ceil(left / 1000);
  const hurry = seconds !== null && seconds <= 5;

  useChange(seconds, () => {
    if (hurry && seconds! > 0 && !picked) buzz(30);
  });

  const vote = async (personId: string, event: React.MouseEvent<HTMLElement>) => {
    if (picked === personId) return;
    setTapped({ player: me.id, person: personId });
    buzz(14);
    layer.current?.burst(event.currentTarget, SPARKS, 18, 24);
    tellDots({ type: 'burst', x: event.clientX, y: event.clientY, strength: 0.5 });
    if (!(await send({ type: 'vote', personId }))) setTapped(null);
  };

  const waiting = room.players.filter((p) => p.online && !view.voted.includes(p.id) && !(p.id === me.id && picked));
  const handOn = mine.filter((p) => p.id !== me.id && !view.voted.includes(p.id));
  const columns = view.lineup.length <= 4 ? 2 : view.lineup.length <= 9 ? 3 : 4;

  return (
    <>
      <div className={styles.top}>
        <Progress view={view} />
        <Ring className={styles.timer} fraction={left === null ? 0 : left / (view.seconds * 1000)} urgent={hurry}>
          <span aria-label={seconds === null ? 'No time limit' : `${seconds} seconds left`}>{seconds ?? '∞'}</span>
        </Ring>
      </div>
      <Question view={view} />

      <div className={join(styles.lineup, picked && styles.decided)} style={{ '--columns': columns } as React.CSSProperties}>
        {view.lineup.map((person, i) => (
          <button
            key={person.id}
            className={join(styles.choice, picked === person.id && styles.picked)}
            style={{ '--i': i } as React.CSSProperties}
            aria-pressed={picked === person.id}
            onClick={(event) => vote(person.id, event)}
          >
            <Medal person={person} className={styles.choiceMedal}>
              <span className={styles.halo} aria-hidden="true" />
              {picked === person.id && (
                <span className={styles.stamp} aria-hidden="true">
                  ✓
                </span>
              )}
            </Medal>
            <span className={styles.choiceName}>{person.name}</span>
          </button>
        ))}
      </div>

      <div className={styles.status} role="status">
        {picked ? (
          <p>
            <strong>{me.name}</strong> picked <strong>{nameOf(view, picked)}</strong>. Change it any time before the count.
          </p>
        ) : (
          <p>
            <strong>{me.name}</strong>, tap whoever fits. Nobody sees your pick until the reveal.
          </p>
        )}
        {handOn.length > 0 && picked && <p className={styles.handOn}>Pass the phone on: {listNames(handOn.map((p) => p.name))} still to vote.</p>}
      </div>

      <Voters players={room.players} voted={picked ? [...view.voted, me.id] : view.voted} />
      {picked && waiting.length > 0 && <p className={styles.hint}>Waiting for {listNames(waiting.map((p) => p.name))}.</p>}
    </>
  );
}

/** Everyone playing, lit up once their vote is in. It never shows who they voted for. */
function Voters({ players, voted }: { players: KitPlayer[]; voted: string[] }) {
  return (
    <ul className={styles.voters} aria-label="Who has voted">
      {players.map((player) => {
        const done = voted.includes(player.id);
        return (
          <li key={player.id} className={join(done && styles.voted, !player.online && !done && styles.away)}>
            <i aria-hidden="true">{done ? '✓' : ''}</i>
            {player.name}
            <span className={styles.hidden}>{done ? ' has voted' : player.online ? ' is still choosing' : ' is away'}</span>
          </li>
        );
      })}
    </ul>
  );
}

// ---- the reveal

function Reveal({ view, room, me, mine, now, layer }: ScreenProps) {
  const result = view.result!;
  const { step, counts, landed } = useReveal(view, now);
  const rows = view.lineup.filter((person) => result.tally.some((t) => t.personId === person.id));
  const crowned = step === 'crown';
  const winners = view.lineup.filter((p) => result.winners.includes(p.id));
  const agreed = mine.filter((p) => result.agreed.includes(p.id));
  const hero = useRef<HTMLDivElement>(null);

  useChange(landed.length, () => buzz(8));
  useChange(crowned, () => {
    if (!crowned) return;
    buzz(agreed.length ? [40, 60, 40, 60, 120] : 60);
    if (hero.current) layer.current?.burst(hero.current, SPARKS, 40, 46);
    if (agreed.length) layer.current?.confetti(SPARKS, 80);
    tellDots({ type: 'burst', x: window.innerWidth / 2, y: window.innerHeight / 3, strength: 1 });
  });

  const secondsToNext = view.deadline === null ? null : Math.max(0, Math.ceil((view.deadline - now) / 1000));
  const last = view.round >= view.rounds;

  return (
    <>
      <div className={styles.top}>
        <Progress view={view} />
      </div>
      <h2 className={join(styles.question, styles.asked)}>
        <small>Who&apos;s most likely to</small>
        <span>{result.question.text}?</span>
      </h2>

      {step === 'drum' ? (
        <div className={styles.drum} role="status">
          <span className={styles.orb} aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <i key={i} style={{ '--i': i } as React.CSSProperties} />
            ))}
          </span>
          <strong>The votes are in</strong>
        </div>
      ) : (
        <>
          {crowned && (
            <div ref={hero} className={join(styles.hero, winners.length > 1 && styles.tie)} role="status">
              <div className={styles.heroMedals}>
                {winners.map((person, i) => (
                  <Medal key={person.id} person={person} className={styles.heroMedal}>
                    <Crown className={styles.heroCrown} />
                    <span className={styles.rays} aria-hidden="true" style={{ '--i': i } as React.CSSProperties} />
                  </Medal>
                ))}
              </div>
              <p className={styles.heroName}>{listNames(winners.map((p) => p.name))}</p>
              <p className={styles.sash}>
                {winners.length > 1 ? 'A tie! Both most likely to ' : 'Most likely to '}
                {result.question.text}
              </p>
              {agreed.length > 0 ? (
                <p className={styles.verdict}>
                  {mine.length > 1 ? `${listNames(agreed.map((p) => p.name))} called it.` : 'You called it.'} <b>+1</b>
                </p>
              ) : (
                view.showVoters &&
                result.tally.some((t) => t.voters.some((v) => v.id === me.id)) && <p className={styles.verdict}>You went your own way.</p>
              )}
            </div>
          )}

          <ul className={join(styles.tally, crowned && styles.settled)}>
            {rows.map((person) => {
              const count = counts[person.id] || 0;
              const votes = landed.filter((vote) => vote.personId === person.id);
              const won = crowned && result.winners.includes(person.id);
              return (
                <li key={person.id} className={join(won && styles.won, crowned && !won && styles.lost)}>
                  <Medal person={person} className={styles.tallyMedal} />
                  <span className={styles.tallyName}>{person.name}</span>
                  <span className={styles.tallyCount} key={count}>
                    {count}
                  </span>
                  <span className={styles.ballots}>
                    {votes.map((vote, i) => (
                      <i key={i} className={vote.voter ? styles.named : undefined}>
                        {vote.voter && (
                          <>
                            <b aria-hidden="true">{initial(vote.voter.name)}</b>
                            <span>{vote.voter.name}</span>
                          </>
                        )}
                      </i>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
          {crowned && (
            <p className={styles.hint} role="status">
              {last ? 'That was the last one. The awards are next' : 'Next question'}
              {secondsToNext !== null && !room.paused ? ` in ${secondsToNext}` : ''}.
            </p>
          )}
        </>
      )}
    </>
  );
}

// ---- the end

function Awards({ view, room, mine, layer }: ScreenProps) {
  const person = (id?: string) => view.lineup.find((p) => p.id === id);
  const board = room.players
    .map((player) => ({ player, score: view.scores[player.id] || 0 }))
    .filter((row) => view.showVoters || mine.some((p) => p.id === row.player.id))
    .sort((a, b) => b.score - a.score);
  const top = Math.max(1, ...board.map((row) => row.score));

  useEffect(() => {
    const timer = setTimeout(() => {
      buzz([40, 60, 40, 60, 160]);
      layer.current?.confetti(SPARKS, 110);
    }, 500);
    return () => clearTimeout(timer);
  }, [layer]);

  return (
    <>
      <h2 className={styles.finale}>
        <Words text="And the awards go to" end="..." />
      </h2>
      <ol className={styles.awards}>
        {view.awards.map((award, i) => {
          const winner = person(award.personId);
          return (
            <li key={i} style={{ '--i': i } as React.CSSProperties}>
              {winner ? (
                <Medal person={winner} className={styles.awardMedal}>
                  {i === 0 && <Crown className={styles.awardCrown} />}
                </Medal>
              ) : (
                <span className={styles.awardInitial} aria-hidden="true">
                  {initial(award.playerName || '')}
                </span>
              )}
              <span>
                <strong>{award.title}</strong>
                {award.detail}
              </span>
            </li>
          );
        })}
      </ol>

      <h3 className={styles.heading}>Every title from this game</h3>
      <ul className={styles.titles}>
        {view.history.map((result, i) => (
          <li key={result.round} style={{ '--i': i } as React.CSSProperties}>
            <span className={styles.titleFaces}>
              {result.winners.map((id) => {
                const winner = person(id);
                return winner && <Medal key={id} person={winner} className={styles.titleMedal} />;
              })}
            </span>
            <span>
              <strong>{listNames(result.winners.map((id) => nameOf(view, id)))}</strong>
              Most likely to {result.question.text}
            </span>
          </li>
        ))}
      </ul>

      {board.length > 0 && (
        <>
          <h3 className={styles.heading}>{view.showVoters ? 'Who voted with the room' : 'How often you voted with the room'}</h3>
          <ul className={styles.board}>
            {board.map(({ player, score }, i) => (
              <li key={player.id} style={{ '--i': i, '--share': score / top } as React.CSSProperties}>
                <span>{player.name}</span>
                <b>{score}</b>
                <i aria-hidden="true" />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

// ---- writing a question

function WriteIn({ view, send, busy }: ScreenProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const left = Math.max(0, view.rounds - view.round);
  const full = view.myWriteIns >= MAX_WRITE_INS_EACH;
  if (!left) return null;

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!(await send({ type: 'write', text }))) return;
    setText('');
    setSent(true);
    setOpen(false);
  };

  return (
    <div className={styles.write}>
      {open ? (
        <form onSubmit={add}>
          <label htmlFor="most-likely-write">Who&apos;s most likely to...</label>
          <div className={styles.writeRow}>
            <input
              id="most-likely-write"
              className={styles.input}
              value={text}
              maxLength={90}
              autoComplete="off"
              autoFocus
              placeholder="forget their own birthday"
              onChange={(event) => setText(event.target.value)}
            />
            <button className={styles.button} disabled={busy || text.trim().length < 3}>
              Add
            </button>
          </div>
          <p className={styles.hint}>It replaces one of the questions still to come. Nobody knows when.</p>
        </form>
      ) : (
        <>
          {sent && (
            <p className={styles.hint} role="status">
              It&apos;s in. It will come up when nobody expects it.
            </p>
          )}
          <button
            className={styles.ghost}
            disabled={full}
            onClick={() => {
              setOpen(true);
              setSent(false);
            }}
          >
            {full ? `Your ${MAX_WRITE_INS_EACH} questions are waiting` : sent ? 'Write another question' : 'Write your own question'}
          </button>
          {view.writeIns > 0 && !sent && (
            <p className={styles.hint}>
              {view.writeIns === 1 ? 'One question from the family is' : `${view.writeIns} questions from the family are`} coming up.
            </p>
          )}
        </>
      )}
    </div>
  );
}
