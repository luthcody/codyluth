'use client';

import React, { useEffect, useState } from 'react';
import { MAX_OWN, Settings, View, allFlippedAt, blanksIn, flipped } from '../../../lib/games/blanks/types';
import { KitPlayer } from '../../../lib/games/kit/types';
import { useElapsed } from '../fibs/clock';
import { Countdown, PhoneProps, PlayerFace, api, calm, deviceToken, tellDots } from '../kit';
import styles from './blanks.module.scss';
import { Badge, Dots, Prompt, Ranking, Seats, Shower, Table, champions, cx, listNames, nameOf } from './parts';

type Props = PhoneProps<View, Settings>;

const buzz = (pattern: number | number[]) => {
  if (!calm()) navigator.vibrate?.(pattern);
};

/** Dot Dot Dot on a phone: your hand of cards, the judge's choice, and who won. */
export default function Phone(props: Props) {
  const { view, room, me } = props;

  // The site's background dots take the colour of the deck.
  useEffect(() => {
    tellDots({ type: 'tint', color: view.rating === 'adult' ? '--hot' : '--violet' });
    return () => {
      tellDots({ type: 'tint', color: null });
    };
  }, [view.rating]);

  // Once a round one of the phones asks the server for cards this family hasn't had. The first to ask is heard.
  const { wants, round, phase } = view;
  useEffect(() => {
    if (!wants) return;
    const token = deviceToken(room.code);
    if (token) api(`/blanks/${room.code}/cards`, { method: 'POST', headers: { 'x-player': token } }).catch(() => undefined);
  }, [wants, round, phase, room.code]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [phase, round, me.id]);

  return (
    <div className={styles.phone} data-rating={view.rating}>
      <header className={styles.top}>
        <Badge rating={view.rating} />
        <span>{view.phase === 'intro' || view.phase === 'over' ? `First to ${view.target}` : `Round ${view.round}, first to ${view.target}`}</span>
        {view.phase === 'play' && view.deadline !== null && <Countdown room={room} until={view.deadline} />}
      </header>
      {view.phase === 'intro' && <Shuffling />}
      {view.phase === 'play' && <Play {...props} />}
      {view.phase === 'judge' && <Judge key={view.round} {...props} />}
      {view.phase === 'win' && <Win {...props} />}
      {view.phase === 'over' && <Over {...props} />}
      {view.phase !== 'over' && view.phase !== 'intro' && <Seats view={view} players={room.players} me={me.id} />}
    </div>
  );
}

function Shuffling() {
  return (
    <section className={styles.cover} role="status">
      <Dots className={styles.bigDots} />
      <h2>Shuffling</h2>
      <p>Finding cards you haven&apos;t seen.</p>
    </section>
  );
}

function Play(props: Props) {
  const { view, room, me, mine, hold } = props;
  const [open, setOpen] = useState('');
  const sharing = mine.length > 1;
  const done = (id: string) => id === view.judge || view.played.includes(id);
  const waiting = room.players.filter((p) => p.online && !done(p.id)).map((p) => p.name);
  const next = done(me.id) ? mine.find((p) => !done(p.id)) : me;

  if (next && (!sharing || open === `${view.round}:${next.id}`))
    return <Hand key={`${view.round}${view.prompt}${next.id}`} {...props} me={next} sharing={sharing} />;

  // On a shared phone nobody's cards show until they say it's them.
  if (next)
    return (
      <>
        <Prompt prompt={view.prompt!} />
        <section className={styles.cover}>
          <PlayerFace player={next} className={styles.coverFace} />
          <h2>{next.id === me.id && !mine.some((p) => view.played.includes(p.id)) ? `${next.name}, you're up` : `Pass it to ${next.name}`}</h2>
          <p>Nobody else should see these cards.</p>
          <button
            type="button"
            className={styles.go}
            onClick={() => {
              hold?.(next.id);
              setOpen(`${view.round}:${next.id}`);
            }}
          >
            I&apos;m {next.name}
          </button>
        </section>
      </>
    );

  const judging = mine.find((p) => p.id === view.judge);
  const played = sharing ? null : view.mine.find((m) => m.id === me.id)?.played;
  return (
    <>
      <Prompt prompt={view.prompt!} cards={played || []} />
      <section className={styles.status} role="status">
        <h2>{judging ? `${sharing ? `${judging.name}, you're` : "You're"} the judge` : 'Your card is down'}</h2>
        <p>
          {judging ? 'Read the card out loud. When everyone has answered, you pick the winner.' : `Poker face. ${nameOf(room.players, view.judge)} is judging.`}
          {waiting.length > 0 && ` Waiting for ${listNames(waiting)}.`}
        </p>
      </section>
    </>
  );
}

function Hand({ view, me, send, busy, sharing }: Props & { sharing: boolean }) {
  const mine = view.mine.find((m) => m.id === me.id);
  const need = blanksIn(view.prompt!);
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState<string[] | null>(null);
  const [swapping, setSwapping] = useState(false);
  if (!mine) return null;

  const tap = (card: string) => {
    buzz(10);
    setOwn(null);
    setPicked((now) => (now.includes(card) ? now.filter((c) => c !== card) : need === 1 ? [card] : [...now, card].slice(-need)));
  };
  const writing = own !== null;
  const cards = writing ? own.map((text) => text.trim()) : picked;
  const ready = cards.length === need && cards.every(Boolean);
  const put = async (event: React.MouseEvent) => {
    const { clientX: x, clientY: y } = event;
    if (!(await send(writing ? { type: 'play', own } : { type: 'play', cards: picked }, me.id))) return;
    buzz([15, 40, 15]);
    tellDots({ type: 'burst', x, y, strength: 0.6 });
  };

  return (
    <>
      <Prompt prompt={view.prompt!} cards={cards} className={styles.stuck} />
      <p className={styles.hint}>
        {sharing && <b>{me.name}: </b>}
        {need > 1 ? `Pick ${need} cards, in order${view.writeIns !== 'once' && mine.canWrite ? ', or write your own' : ''}.` : 'Tap a card to try it in the blank.'}
      </p>
      <ul className={styles.hand}>
        {mine.hand.map((card, i) => {
          const at = picked.indexOf(card);
          return (
            <li key={card} style={{ '--i': i, '--tilt': `${(((i * 37) % 5) - 2) * 0.5}deg` } as React.CSSProperties}>
              <button type="button" className={cx(styles.card, card.length <= 12 && styles.punchy, at >= 0 && styles.lit)} aria-pressed={at >= 0} onClick={() => tap(card)}>
                <span>{card}</span>
                {at >= 0 && need > 1 && <em>{at + 1}</em>}
              </button>
            </li>
          );
        })}
        {(need === 1 || view.writeIns !== 'once') &&
          mine.canWrite &&
          (own ?? [null]).map((text, i) => (
            <li key={`own ${i}`} style={{ '--i': 7 + i, '--tilt': '0deg' } as React.CSSProperties}>
              {text !== null ? (
                <textarea
                  className={styles.own}
                  value={text}
                  autoFocus={i === 0}
                  maxLength={MAX_OWN}
                  rows={3}
                  aria-label={need > 1 ? `Your own answer ${i + 1}` : 'Your own card'}
                  placeholder={need > 1 ? `Your answer ${i + 1}` : 'Your own answer'}
                  onChange={(event) => setOwn((now) => now && now.map((t, at) => (at === i ? event.target.value.replace(/\n/g, ' ') : t)))}
                />
              ) : (
                <button
                  type="button"
                  className={styles.blankCard}
                  onClick={() => {
                    setPicked([]);
                    setOwn(Array(need).fill(''));
                  }}
                >
                  <b>Write your own</b>
                  {{ once: 'Once a game', random: 'Surprise blank card!', every: 'Any round' }[view.writeIns]}
                </button>
              )}
            </li>
          ))}
      </ul>
      {mine.canSwap &&
        (swapping ? (
          <div className={styles.ask} role="alert">
            <p>Replace all {mine.hand.length} cards? You can only do this once a game.</p>
            <button
              type="button"
              className={styles.go}
              disabled={busy}
              onClick={async () => {
                if (!(await send({ type: 'swap' }, me.id))) return;
                buzz(15);
                setPicked([]);
                setSwapping(false);
              }}
            >
              Replace them
            </button>
            <button type="button" className={styles.link} onClick={() => setSwapping(false)}>
              Keep these
            </button>
          </div>
        ) : (
          <button type="button" className={styles.link} onClick={() => setSwapping(true)}>
            Replace all my cards
          </button>
        ))}
      <div className={styles.dock}>
        <button type="button" className={styles.go} disabled={!ready || busy} onClick={put}>
          {ready ? 'Play it' : writing ? (cards.some(Boolean) ? 'One more answer' : 'Write something') : need > 1 && picked.length ? 'One more card' : 'Pick a card'}
        </button>
      </div>
    </>
  );
}

function Judge({ view, room, mine, send, busy }: Props) {
  const elapsed = useElapsed(room, view.startedAt);
  const open = flipped(elapsed, view.entries.length);
  const ready = elapsed >= allFlippedAt(view.entries.length);
  const [choice, setChoice] = useState<string | null>(null);
  const judge = mine.find((p) => p.id === view.judge);
  const lit = (ready && view.entries.find((e) => e.id === choice)) || (!ready || !judge ? view.entries[open - 1] : null) || null;

  useEffect(() => {
    if (open) buzz(8);
  }, [open]);

  return (
    <>
      <Prompt prompt={view.prompt!} cards={lit?.cards} className={styles.stuck} />
      <section className={styles.status} role="status">
        <h2>{!ready ? 'Here they come' : judge ? `${mine.length > 1 ? `${judge.name}, pick` : 'Pick'} the best one` : `${nameOf(room.players, view.judge)} is choosing`}</h2>
      </section>
      <Table entries={view.entries} open={open} lit={lit?.id ?? null} players={room.players} onPick={judge && ready ? setChoice : undefined} />
      {judge && ready && (
        <div className={styles.dock}>
          <button type="button" className={styles.go} disabled={!choice || busy} onClick={() => send({ type: 'pick', entry: choice }, judge.id)}>
            {choice ? 'This one wins' : 'Tap a card to read it'}
          </button>
        </div>
      )}
    </>
  );
}

const winnerOf = (view: View, players: KitPlayer[]) => {
  const entry = view.entries.find((e) => e.id === view.winner);
  return { entry, player: players.find((p) => p.id === entry?.by) };
};

function Win({ view, room, mine }: Props) {
  const { entry, player } = winnerOf(view, room.players);
  const ours = mine.some((p) => p.id === player?.id);
  useEffect(() => {
    buzz(ours ? [40, 60, 40, 60, 140] : 40);
    tellDots({ type: 'burst', x: window.innerWidth / 2, y: window.innerHeight / 3, strength: ours ? 1 : 0.5 });
  }, [ours]);
  return (
    <>
      {ours && <Shower />}
      <Prompt prompt={view.prompt!} cards={entry?.cards} className={styles.winning} />
      <section className={styles.victor} role="status">
        {player && <PlayerFace player={player} />}
        <h2>{ours && mine.length === 1 ? 'You win the round' : `${player?.name || 'Someone'} wins the round`}</h2>
      </section>
      {view.entries.length > 1 && <Table entries={view.entries} open={view.entries.length} lit={null} winner={view.winner} players={room.players} />}
    </>
  );
}

function Over({ view, room, mine }: Props) {
  const best = champions(view, room.players);
  const ours = mine.some((p) => best.includes(p));
  useEffect(() => {
    buzz(ours ? [40, 60, 40, 60, 40, 60, 200] : 60);
  }, [ours]);
  return (
    <>
      <Shower />
      <section className={styles.cover}>
        {best.map((p) => (
          <PlayerFace key={p.id} player={p} className={styles.coverFace} />
        ))}
        <h2>{best.length ? `${listNames(best.map((p) => p.name))} ${best.length > 1 ? 'win' : 'wins'}!` : 'The end'}</h2>
      </section>
      <Ranking view={view} players={room.players} />
      {view.history.length > 0 && (
        <section className={styles.album}>
          <h3>Every winning card</h3>
          {[...view.history].reverse().map((won, i) => (
            <figure key={i}>
              <Prompt prompt={won.prompt} cards={won.cards} />
              <figcaption>{won.byName}</figcaption>
            </figure>
          ))}
        </section>
      )}
    </>
  );
}
