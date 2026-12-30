'use client';

import React, { useEffect, useState } from 'react';
import styles from './telephone.module.scss';
import { TvProps } from '../kit/types';
import { Countdown, PlayerFace } from '../kit';
import { Entry, Settings, View } from '../../../lib/games/telephone/types';
import { Card, Journey, Ladder, Podium, WORD, lookup, verb, winnerLine } from './parts';
import { Picture } from './picture';
import { Thumb } from './thumb';

type Props = TvProps<View, Settings>;

const HINT = {
  write: 'Write something for the next person to draw.',
  draw: 'Draw what you were handed. No letters!',
  guess: 'Say what you think the drawing is.',
};

/** Everyone on a loop of string, with the notes travelling from one to the next. */
function Loop({ view, room, size }: Props) {
  const find = lookup(room.players);
  const ids = view.order.filter((id) => view.status[id]);
  const [w, h] = size === 'half' ? [92, 72] : [58, 44];
  const rx = w / 2 - 7;
  const ry = h / 2 - 8;
  const spot = (i: number) => {
    const angle = (i / Math.max(1, ids.length)) * Math.PI * 2 - Math.PI / 2;
    return { x: w / 2 + Math.cos(angle) * rx, y: h / 2 + Math.sin(angle) * ry };
  };
  const u = (n: number) => `calc(var(--u) * ${n.toFixed(2)})`;
  const face = Math.min(7.5, Math.max(4.2, 40 / Math.max(1, ids.length) + 1.5));
  return (
    <div className={styles.loop} style={{ width: u(w), height: u(h), fontSize: u(face / 2.1) }}>
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <ellipse cx={w / 2} cy={h / 2} rx={rx} ry={ry} />
      </svg>
      {ids.map((id, i) => {
        const here = spot(i);
        const from = spot(i - 1);
        return (
          <div key={id} className={`${styles.seat} ${styles[view.status[id]]}`} style={{ left: u(here.x), top: u(here.y) }}>
            {/* The note that has just arrived from the person before. */}
            {view.step > 0 && (
              <i key={view.step} className={styles.flying} style={{ '--dx': u(from.x - here.x), '--dy': u(from.y - here.y), '--i': i } as React.CSSProperties} />
            )}
            <PlayerFace player={find(id)} />
            <span className={styles.badge} aria-hidden="true">
              {view.status[id] === 'done' ? '✓' : view.status[id] === 'working' ? <b /> : '?'}
            </span>
            <small>{find(id).name}</small>
          </div>
        );
      })}
      <p className={styles.loopWord} key={view.step}>
        {WORD[view.doing]}!
      </p>
    </div>
  );
}

/** One step, as big as the screen allows. */
function Big({ entry, replayMs }: { entry: Entry; replayMs: number }) {
  if (entry.kind === 'draw') return <Picture sheet={entry.sheet} replayMs={replayMs} className={styles.tvPad} />;
  return (
    <div className={`${styles.tvPad} ${styles.bigNote}`}>
      <q style={{ fontSize: `${Math.max(0.42, 1 - (entry.text || '').length / 70)}em` }}>{entry.text}</q>
    </div>
  );
}

const SLIDE_MS = 6000;

/** The big screen: who is still scribbling, then every chain played back, then the scores. */
export default function Tv(props: Props) {
  const { view, room, size } = props;
  const find = lookup(room.players);
  const show = view.show;
  const [slide, setSlide] = useState(0);
  const done = view.phase === 'done';
  const slides = view.chains.flatMap((chain, c) => chain.entries.map((entry, i) => ({ entry, i, c, chain })));

  useEffect(() => {
    if (!done || slides.length < 2) return;
    const timer = setInterval(() => setSlide((n) => n + 1), SLIDE_MS);
    return () => clearInterval(timer);
  }, [done, slides.length]);

  if (view.phase === 'play') {
    const busy = Object.values(view.status).filter((status) => status !== 'done').length;
    return (
      <div className={styles.tv} data-size={size} data-phase="play">
        <div className={styles.tvSide}>
          <p className={styles.tvRound}>
            Step {view.step + 1} of {view.steps}
          </p>
          <p key={view.step} className={styles.tvHeadline}>
            <span>
              Everyone <b>{view.doing === 'write' ? 'writes' : view.doing === 'draw' ? 'draws' : 'guesses'}</b>
            </span>
          </p>
          <p className={styles.tvHint}>{HINT[view.doing]}</p>
          <p className={styles.tvHint}>
            <b>{view.seconds} seconds each.</b> Your clock starts when you look.
          </p>
          <p className={styles.tvWaiting}>{busy ? `Waiting for ${busy}` : 'Passing them on...'}</p>
        </div>
        <Loop {...props} />
      </div>
    );
  }

  if (show) {
    const current = show.entries[show.entries.length - 1];
    return (
      <div className={styles.tv} data-size={size} data-phase="show" data-stage={show.stage}>
        {show.stage === 'reveal' ? (
          <>
            <Big key={`${show.chain}:${show.entries.length}`} entry={current} replayMs={6000} />
            <div className={styles.tvSide}>
              <p className={styles.tvRound}>
                Chain {show.n} of {show.of}
              </p>
              <p key={show.entries.length} className={styles.tvHeadline}>
                <PlayerFace player={find(current.by, current.byName)} />
                <span>
                  <b>{current.byName}</b> {verb(current, show.entries.length - 1)}
                  {current.kind === 'draw' ? ' this' : ''}
                </span>
              </p>
              <ol className={styles.trail}>
                {show.entries.map((entry, i) => (
                  <li key={i} className={i === show.entries.length - 1 ? styles.now : undefined}>
                    <PlayerFace player={find(entry.by, entry.byName)} />
                    <span>{entry.kind === 'draw' ? <em>{entry.byName}’s drawing</em> : entry.text}</span>
                  </li>
                ))}
                {Array.from({ length: show.length - show.entries.length }, (_, i) => (
                  <li key={`later${i}`} className={styles.later}>
                    <i />
                    <span>?</span>
                  </li>
                ))}
              </ol>
            </div>
          </>
        ) : (
          <>
            <div className={styles.tvCards} data-many={show.entries.length > 6 ? 'yes' : show.entries.length > 3 ? 'some' : 'no'}>
              {show.entries.map((entry, i) => (
                <Card key={`${show.chain}:${i}`} entry={entry} index={i} find={find} />
              ))}
            </div>
            <div className={styles.tvSide}>
              <p className={styles.tvRound}>
                Chain {show.n} of {show.of}: {show.ownerName}’s
              </p>
              <p className={styles.tvHeadline}>
                <span>{show.survived ? <b>It made it!</b> : <>How did <b>that</b> happen?</>}</span>
              </p>
              <Journey chain={show} />
            </div>
          </>
        )}
      </div>
    );
  }

  if (view.vote) {
    const vote = view.vote;
    const count = vote.drawings.length;
    const voters = room.players.filter((player) => vote.drawings.some((drawing) => drawing.by !== player.id)).length;
    return (
      <div className={styles.tv} data-size={size} data-phase="vote">
        <div className={styles.tvGallery} data-many={count > 15 ? 'lots' : count > 8 ? 'yes' : count > 4 ? 'some' : 'no'}>
          {vote.drawings.map((drawing, i) => (
            <div key={drawing.sheet} className={styles.entry} style={{ '--i': i } as React.CSSProperties}>
              <Thumb sheet={drawing.sheet} />
              <span className={styles.caption}>
                <PlayerFace player={find(drawing.by, drawing.byName)} />
                <span>{drawing.prompt || `${drawing.byName}’s drawing`}</span>
              </span>
            </div>
          ))}
        </div>
        <div className={styles.tvSide}>
          <p className={styles.tvRound}>The big vote</p>
          <p className={styles.tvHeadline}>
            <span>
              Pick the <b>{vote.most === 1 ? 'best drawing' : `${vote.most} best drawings`}</b> on your phone
            </span>
          </p>
          <p className={styles.tvHint}>
            The top three earn their artists <b>300, 200 and 100</b> points.
          </p>
          <Countdown room={room} until={vote.until} className={styles.tvCount} />
          <p className={styles.tvWaiting}>
            {vote.done.length} of {voters} voted
          </p>
        </div>
      </div>
    );
  }

  if (view.top.length) {
    return (
      <div className={styles.tv} data-size={size} data-phase="done">
        <div className={styles.tvPodium}>
          <Podium top={view.top} find={find} most={size === 'half' ? 4 : 5} />
        </div>
        <div className={styles.tvSide}>
          <p className={styles.tvRound}>Final score</p>
          <p className={styles.tvHeadline}>
            <span>
              <b>{winnerLine(view, find)}</b>
            </span>
          </p>
          <Ladder view={view} players={room.players} most={size === 'half' ? 10 : 6} />
        </div>
      </div>
    );
  }

  const shown = slides.length ? slides[slide % slides.length] : null;
  return (
    <div className={styles.tv} data-size={size} data-phase="done">
      {shown ? <Big key={slide} entry={shown.entry} replayMs={3500} /> : <div className={`${styles.tvPad} ${styles.bigNote}`}><q>The end</q></div>}
      <div className={styles.tvSide}>
        <p className={styles.tvRound}>Final score</p>
        <p className={styles.tvHeadline}>
          <span>
            <b>{winnerLine(view, find)}</b>
          </span>
        </p>
        {shown && (
          <p key={slide} className={styles.tvCaption}>
            {shown.chain.ownerName}’s chain: <b>{shown.entry.byName}</b> {verb(shown.entry, shown.i)}
            {shown.entry.kind === 'draw' ? ' this' : ''}
          </p>
        )}
        <Ladder view={view} players={room.players} most={size === 'half' ? 10 : 6} />
      </div>
    </div>
  );
}
