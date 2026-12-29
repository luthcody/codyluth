'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BingoCardView, BingoSettings, BingoView, PARTY_MS, SHOUT_WINDOW_MS, linesOf } from '../../../lib/games/bingo';
import { Person } from '../../../lib/games/types';
import { Face, PhoneProps, calm, tellDots } from '../kit';
import styles from './bingo.module.scss';
import { confetti, middleOf, screenMiddle, splash } from './effects';
import { Ring, Stamp, Tiles, goalText, listNames, nameOf, useGameNow, useSecondsLeft, winText } from './parts';

const INK = ['--hot', '--accent', '--strong'];

/** A player's phone: the caller along the top, then a card for everyone sharing the phone. */
export default function Phone({ view, room, me, mine, send }: PhoneProps<BingoView, BingoSettings>) {
  const box = useRef<HTMLDivElement>(null);
  const now = useGameNow(room);
  const [inked, setInked] = useState<string[]>([]); // stamps on their way to the server: "player:square"
  const people = new Map(view.pool.map((person) => [person.id, person]));
  const current = people.get(view.calls[view.calls.length - 1]);

  // The holder's card comes first, then everyone else's on this phone.
  const cards = [...view.cards].sort((a, b) => Number(b.playerId === me.id) - Number(a.playerId === me.id));
  const stageWinners = view.winners.filter((w) => w.stage === view.stage);
  const iWon = stageWinners.some((w) => mine.some((p) => p.id === w.playerId));

  // Forget local stamps once the server has them, or when a new round is dealt.
  const firstFace = view.pool[0]?.id;
  const notStarted = view.calls.length === 0;
  useEffect(() => setInked([]), [firstFace, notStarted]);

  // A little kick in the background dots for every new face.
  useEffect(() => {
    if (!view.calls.length || calm()) return;
    tellDots({ type: 'burst', x: window.innerWidth / 2, y: 90, color: '--accent', strength: 0.35 });
  }, [view.calls.length]);

  // Confetti for a win on this phone.
  useEffect(() => {
    if (iWon) confetti(box.current, INK, 80);
  }, [iWon, view.stage]);

  async function stamp(card: BingoCardView, square: number, target: HTMLElement) {
    const key = `${card.playerId}:${square}`;
    if (inked.includes(key)) return;
    setInked((all) => [...all, key]);
    if (box.current) {
      const { x, y } = middleOf(target, box.current);
      splash(box.current, x, y, INK);
    }
    tellDots({ type: 'burst', ...screenMiddle(target), color: '--hot', strength: 0.3 });
    navigator.vibrate?.(18);
    const sent = await send({ type: 'mark', square }, card.playerId);
    if (!sent) setInked((all) => all.filter((k) => k !== key));
  }

  function shout(card: BingoCardView) {
    confetti(box.current, INK, 50);
    navigator.vibrate?.([30, 40, 30, 40, 80]);
    return send({ type: 'bingo' }, card.playerId);
  }

  return (
    <div ref={box} className={styles.phone}>
      <Caller
        view={view}
        current={current}
        people={people}
        now={now}
        paused={room.paused}
        names={(id) => nameOf(room.players, id)}
        onCard={cards
          .filter((card) => card.cells.some((person, i) => person?.id === current?.id && card.ready.includes(i) && !inked.includes(`${card.playerId}:${i}`)))
          .map((card) => (mine.length > 1 ? nameOf(room.players, card.playerId) : ''))}
      />

      {cards.length > 1 && (
        <nav className={styles.jump} aria-label="Cards on this phone">
          {cards.map((card) => {
            const waiting = card.ready.filter((i) => !inked.includes(`${card.playerId}:${i}`)).length;
            return (
              <button
                key={card.playerId}
                type="button"
                className={waiting ? styles.calls : ''}
                onClick={() => document.getElementById(`bingo-card-${card.playerId}`)?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' })}
              >
                {nameOf(room.players, card.playerId)}
                {waiting > 0 && <b key={waiting}>{waiting}</b>}
              </button>
            );
          })}
        </nav>
      )}

      {view.phase === 'over' && <Results view={view} names={(id) => nameOf(room.players, id)} mine={mine.map((p) => p.id)} />}

      {cards.map((card) => (
        <Card
          key={card.playerId}
          card={card}
          view={view}
          name={mine.length > 1 ? nameOf(room.players, card.playerId) : ''}
          person={room.players.find((p) => p.id === card.playerId)?.person || null}
          inked={inked.filter((key) => key.startsWith(`${card.playerId}:`)).map((key) => Number(key.split(':')[1]))}
          onStamp={stamp}
          onShout={shout}
        />
      ))}
      {!cards.length && <p className={styles.note}>Your card is being dealt...</p>}
    </div>
  );
}

/** The strip along the top that shows who has just been called. It stays in view while you scroll. */
function Caller({
  view,
  current,
  people,
  now,
  paused,
  names,
  onCard,
}: {
  /** Whose cards on this phone have the newest face waiting for a stamp. One empty name when the phone isn't shared. */
  onCard: string[];
  view: BingoView;
  current: Person | undefined;
  people: Map<string, Person>;
  now: () => number;
  paused: boolean;
  names: (id: string) => string;
}) {
  const time = now();
  const partying = view.phase === 'play' && !!view.partyUntil && time < view.partyUntil;
  const shoutLeft = useSecondsLeft(now, view.closeAt);
  const startLeft = useSecondsLeft(now, view.calls.length ? null : view.nextAt);
  const recent = view.calls.slice(-5, -1).reverse();
  const shouters = view.winners.filter((w) => w.stage === view.stage).map((w) => names(w.playerId));
  const lineWinners = view.winners.filter((w) => w.stage === 'line').map((w) => names(w.playerId));

  if (view.closeAt) {
    return (
      <div className={`${styles.caller} ${styles.shouted}`} role="status">
        <Tiles lively />
        <p>
          <strong>{listNames(shouters)}</strong> shouted! Anyone else? <b className={styles.count}>{shoutLeft}</b>
        </p>
        <span className={styles.drain} style={{ animationDuration: `${SHOUT_WINDOW_MS}ms` }} />
      </div>
    );
  }

  if (partying) {
    return (
      <div className={`${styles.caller} ${styles.shouted}`} role="status">
        <p className={styles.big}>A line for {listNames(lineWinners)}!</p>
        <p>Keep going. Next is the whole card.</p>
      </div>
    );
  }

  if (!current) {
    return (
      <div className={styles.caller} role="status">
        <p className={styles.big}>Eyes down!</p>
        <p>
          First face in <b className={styles.count} key={startLeft}>{startLeft}</b>
        </p>
      </div>
    );
  }

  return (
    <div className={styles.caller}>
      <span className={styles.ball} key={current.id}>
        <Face person={current} />
        <Ring
          until={view.nextAt}
          length={partyLength(view, time) ?? view.speed}
          now={time}
          paused={paused}
        />
      </span>
      <span className={styles.calling} aria-live="polite">
        <small className={onCard.length && view.phase === 'play' ? styles.hit : ''}>
          {view.phase === 'over'
            ? 'Last face'
            : onCard.length
              ? onCard[0]
                ? `On ${listNames(onCard)}'s card!`
                : 'On your card!'
              : `Playing for ${goalText(view.stage)}`}
        </small>
        <strong key={current.id}>{current.name}</strong>
      </span>
      <span className={styles.recent} aria-label="Called before">
        {recent.map((id) => (
          <i key={id}>{people.get(id) && <Face person={people.get(id)!} />}</i>
        ))}
      </span>
    </div>
  );
}

/** Just after a line is cheered the wait for the next face is the party, not the usual gap. */
const partyLength = (view: BingoView, time: number) =>
  view.partyUntil && view.nextAt === view.partyUntil && time < view.partyUntil ? PARTY_MS : null;

function Card({
  card,
  view,
  name,
  person,
  inked,
  onStamp,
  onShout,
}: {
  card: BingoCardView;
  view: BingoView;
  name: string;
  /** The card's owner, if they picked themselves from the family photos. */
  person: Person | null;
  inked: number[];
  onStamp: (card: BingoCardView, square: number, target: HTMLElement) => void;
  onShout: (card: BingoCardView) => Promise<boolean>;
}) {
  const [shouting, setShouting] = useState(false);
  const grid = useRef<HTMLDivElement>(null);

  // The squares are dealt onto the card one by one. Done here rather than in the stylesheet,
  // so a square doesn't deal itself again each time it changes.
  const dealt = card.cells.map((person) => person?.id).join();
  useEffect(() => {
    if (!grid.current || calm()) return;
    Array.from(grid.current.children).forEach((square, i) => {
      square.animate([{ transform: 'scale(0) rotate(-20deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], {
        duration: 450,
        delay: 150 + i * 40,
        easing: 'cubic-bezier(0.3, 1.6, 0.5, 1)',
        fill: 'backwards',
      });
    });
  }, [dealt]);
  const marked = Array.from(new Set([...card.marked, ...inked]));
  const playing = view.phase === 'play';
  // Worked out here as well as on the server, so the button appears the moment the last stamp lands.
  const line =
    card.won ||
    (view.stage === 'full'
      ? marked.length === card.cells.length
        ? marked
        : null
      : linesOf(view.size).find((squares) => squares.every((i) => marked.includes(i))) || null);
  const canShout = playing && !card.won && !!line;
  const need = Math.max(0, card.need - inked.filter((i) => !card.marked.includes(i)).length);
  const waiting = card.ready.filter((i) => !inked.includes(i)).length;

  function tap(square: number, target: HTMLElement) {
    if (!playing || marked.includes(square)) return;
    if (card.ready.includes(square)) return onStamp(card, square, target);
    // Not called yet: a shake of the head.
    if (!calm()) {
      target.animate(
        [{ transform: 'none' }, { transform: 'translateX(-5px) rotate(-3deg)' }, { transform: 'translateX(5px) rotate(3deg)' }, { transform: 'none' }],
        { duration: 260, iterations: 1 },
      );
    }
  }

  return (
    <section id={`bingo-card-${card.playerId}`} className={`${styles.card} ${card.won ? styles.winner : ''} ${need === 1 && playing && !canShout ? styles.close : ''}`}>
      <header>
        <Tiles className={styles.cardTiles} />
        {name && person && (
          <span className={styles.who}>
            <Face person={person} />
          </span>
        )}
        {name && <strong className={styles.owner}>{name}</strong>}
        {playing && !canShout && !card.won && (
          <span className={styles.chip} key={`${need}-${waiting}`}>
            {waiting ? `${waiting} to stamp!` : need === 1 ? 'One to go!' : `${need} to go`}
          </span>
        )}
        {card.won && <span className={styles.chip}>{winText(view.stage)}</span>}
      </header>

      <div ref={grid} className={styles.grid} style={{ '--size': view.size } as React.CSSProperties}>
        {card.cells.map((person, i) => {
          const isMarked = marked.includes(i);
          const state = [
            styles.square,
            isMarked ? styles.marked : '',
            card.ready.includes(i) && !isMarked ? styles.ready : '',
            line?.includes(i) ? styles.lined : '',
          ].join(' ');
          const style = { '--i': i, '--step': line ? line.indexOf(i) : 0 } as React.CSSProperties;
          if (!person) {
            return (
              <span key={i} className={`${state} ${styles.free}`} style={style}>
                <Stamp index={i} still />
              </span>
            );
          }
          return (
            <button
              key={i}
              type="button"
              className={state}
              style={style}
              aria-pressed={isMarked}
              aria-label={`${person.name}${isMarked ? ', stamped' : card.ready.includes(i) ? ', called' : ''}`}
              onClick={(event) => tap(i, event.currentTarget)}
            >
              <span className={styles.photo}>
                <Face person={person} />
                {isMarked && <Stamp index={i} />}
              </span>
              <span className={styles.label}>{person.name}</span>
            </button>
          );
        })}
      </div>

      {canShout && (
        <button
          type="button"
          className={styles.shout}
          disabled={shouting}
          onClick={async () => {
            setShouting(true);
            await onShout(card);
            setShouting(false);
          }}
        >
          <Tiles lively />
          <span>Tap to shout!</span>
        </button>
      )}
    </section>
  );
}

/** Who won, once the round is over. */
function Results({ view, names, mine }: { view: BingoView; names: (id: string) => string; mine: string[] }) {
  const of = (stage: 'line' | 'full') => view.winners.filter((w) => w.stage === stage);
  const champions = of(view.stage);
  const won = champions.some((w) => mine.includes(w.playerId));
  return (
    <div className={`${styles.results} ${won ? styles.mineWon : ''}`} role="status">
      <Tiles lively />
      <p className={styles.big}>{won ? 'You won!' : `${listNames(champions.map((w) => names(w.playerId)))} won!`}</p>
      {view.goal === 'both' && of('line').length > 0 && <p>First line: {listNames(of('line').map((w) => names(w.playerId)))}</p>}
      {view.goal === 'both' && <p>Whole card: {listNames(of('full').map((w) => names(w.playerId)))}</p>}
    </div>
  );
}
