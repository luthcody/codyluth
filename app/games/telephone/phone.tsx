'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './telephone.module.scss';
import { PhoneProps } from '../kit/types';
import { Countdown, calm, showError, tellDots, useClock } from '../kit';
import { MAX_TEXT, MyTask, Settings, View } from '../../../lib/games/telephone/types';
import { Op } from '../sketch/ink';
import { Pad } from './pad';
import { Card, Journey, Ladder, Line, Timer, WORD, lookup, winnerLine } from './parts';
import { Picture, sendPicture } from './picture';

type Props = PhoneProps<View, Settings>;

const cheer = (color = '--accent') => tellDots({ type: 'burst', x: window.innerWidth / 2, y: window.innerHeight / 3, color, strength: 0.4 });

/** Writing, drawing or guessing, against the clock. Whatever is there when time runs out is sent. */
function Work({ task, view, room, send }: Props & { task: MyTask }) {
  const clock = useClock(room);
  const strokes = useRef<Op[]>([]);
  const sent = useRef(false);
  const [count, setCount] = useState(0);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const expired = task.deadline !== null && clock.fractionLeft(task.deadline, view.seconds * 1000) <= 0;

  const submit = async (timeUp: boolean, given?: string) => {
    if (sent.current) return;
    sent.current = true;
    setSending(true);
    let ok = false;
    if (task.kind === 'draw') {
      const ops = strokes.current;
      const saved = ops.length > 0 && !!task.pen && (await sendPicture(room.code, task.pen, ops));
      if (saved || timeUp) ok = await send({ type: 'submit', strokes: saved ? ops.length : 0, timeUp });
      else showError(new Error(ops.length ? "Your drawing couldn't be sent. Try again." : 'Draw something first.'));
    } else {
      ok = await send({ type: 'submit', text: given ?? text, timeUp });
    }
    if (ok) cheer();
    // A refused send can be tried again, unless the clock has already run out.
    else if (!timeUp) sent.current = false;
    setSending(false);
  };

  const latest = useRef(submit);
  useEffect(() => {
    latest.current = submit;
  });
  useEffect(() => {
    if (expired) latest.current(true);
  }, [expired]);

  // The pad and its tools need most of a phone's screen, so the page's header makes way.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (task.kind !== 'draw') return;
    // Once the screen has settled into place, or it would stop short or go too far.
    const timer = setTimeout(() => top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 500);
    return () => clearTimeout(timer);
  }, [task.kind]);

  const form = (label: string, placeholder: string, button: string) => (
    <form
      className={styles.answer}
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim()) submit(false);
      }}
    >
      <input value={text} onChange={(event) => setText(event.target.value)} maxLength={MAX_TEXT} placeholder={placeholder} aria-label={label} autoComplete="off" autoCapitalize="off" enterKeyHint="send" autoFocus />
      <button type="submit" className={styles.primary} disabled={!text.trim() || sending || expired}>
        {button}
      </button>
    </form>
  );

  return (
    <div className={styles.stack} ref={top}>
      <Timer room={room} deadline={task.deadline} seconds={view.seconds} />
      {task.kind === 'write' && (
        <>
          <h2 className={styles.heading}>Write something to draw</h2>
          <p className={styles.lead}>Anything at all. The next person has to draw it.</p>
          {form('Something to draw', 'a cat driving a bus', 'Send')}
          <div className={styles.ideas}>
            <span>or tap one</span>
            {task.ideas.map((idea, i) => (
              <button key={idea} type="button" style={{ '--i': i } as React.CSSProperties} disabled={sending || expired} onClick={() => submit(false, idea)}>
                {idea}
              </button>
            ))}
          </div>
        </>
      )}
      {task.kind === 'draw' && (
        <>
          <div className={styles.brief}>
            <small>{task.from} says: draw this</small>
            <q>{task.text}</q>
          </div>
          <Pad
            onChange={(drawn) => {
              strokes.current = drawn;
              setCount(drawn.length);
            }}
            locked={sending || expired}
          />
          <button type="button" className={styles.primary} disabled={!count || sending || expired} onClick={() => submit(false)}>
            {sending ? 'Sending...' : 'Done'}
          </button>
        </>
      )}
      {task.kind === 'guess' && (
        <>
          <h2 className={styles.heading}>What on earth is this?</h2>
          <p className={styles.lead}>{task.from} drew it. Say what you see.</p>
          <Picture sheet={task.sheet} replayMs={1800} />
          {form('Your guess', 'It is...', 'Guess')}
        </>
      )}
    </div>
  );
}

function Play(props: Props) {
  const { view, room, me, mine, send, busy, hold } = props;
  const task: MyTask | undefined = view.tasks[me.id];
  const alone = mine.length === 1;
  const mustLook = !!task && !task.opened && !task.done;
  // With a phone to yourself there's nobody to hide it from, so it opens by itself.
  const auto = mustLook && alone && !room.paused;
  useEffect(() => {
    if (auto) send({ type: 'open' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, view.step, me.id]);

  if (!task) {
    return (
      <div className={styles.stack}>
        <h2 className={styles.heading}>You’re in the next game</h2>
        <p className={styles.lead}>This one had already started. Watch the TV: you can still vote for your favourites at the end.</p>
        <Line view={view} players={room.players} />
      </div>
    );
  }

  if (task.done) {
    const next = mine.find((player) => player.id !== me.id && view.tasks[player.id] && !view.tasks[player.id].done);
    return (
      <div className={styles.stack}>
        <p className={styles.sent}>Sent down the line</p>
        {next ? (
          <div className={styles.cover}>
            <h2 className={styles.heading}>Pass the phone to {next.name}</h2>
            <p className={styles.lead}>
              {next.name} gets {view.seconds} seconds from the tap. No peeking, {me.name}.
            </p>
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              onClick={() => {
                hold?.(next.id);
                send({ type: 'open' }, next.id);
              }}
            >
              I’m {next.name}, show me
            </button>
          </div>
        ) : (
          <>
            <h2 className={styles.heading}>Waiting for the slowcoaches</h2>
            <Line view={view} players={room.players} me={me.id} />
          </>
        )}
      </div>
    );
  }

  if (mustLook) {
    return (
      <div className={`${styles.stack} ${styles.cover}`}>
        <span className={styles.bigWord}>{WORD[task.kind]}!</span>
        {alone ? (
          <p className={styles.lead}>Here it comes...</p>
        ) : (
          <>
            <h2 className={styles.heading}>{me.name}, it’s your go</h2>
            <p className={styles.lead}>Make sure only {me.name} can see the screen. You get {view.seconds} seconds from the tap.</p>
          </>
        )}
        <button type="button" className={styles.primary} disabled={busy} onClick={() => send({ type: 'open' })}>
          {alone ? 'Show me' : `I’m ${me.name}, show me`}
        </button>
      </div>
    );
  }

  return <Work key={`${me.id}:${view.step}`} {...props} task={task} />;
}

function Show({ view, room, me, mine, send, busy, hold }: Props) {
  const show = view.show!;
  const find = lookup(room.players);
  const end = useRef<HTMLDivElement>(null);
  const voting = show.stage === 'vote';
  const mayVote = (id: string) => show.entries.some((entry) => entry.by !== id);
  const myVote = show.myVotes[me.id];
  const next = voting && (myVote !== undefined || !mayVote(me.id)) ? mine.find((player) => player.id !== me.id && show.myVotes[player.id] === undefined && mayVote(player.id)) : undefined;
  const most = Math.max(0, ...show.entries.map((entry) => entry.votes));

  useEffect(() => {
    if (show.stage === 'reveal') end.current?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'end' });
  }, [show.entries.length, show.chain, show.stage]);

  return (
    <div className={styles.stack} data-stage={show.stage}>
      <p className={styles.eyebrow}>
        Chain {show.n} of {show.of}
      </p>
      <h2 className={styles.heading}>{voting ? 'Which step was best?' : show.stage === 'result' ? 'And the favourite is...' : `It started with ${show.ownerName}...`}</h2>
      {voting && (
        <div className={styles.callout}>
          <Countdown room={room} until={show.until} />
          {myVote !== undefined ? <span>Vote in. {next ? '' : 'Waiting for the rest.'}</span> : mayVote(me.id) ? <span>{me.name}, tap your favourite step</span> : <span>This one is all yours, so no vote for you.</span>}
          {next && (
            <button type="button" className={styles.secondary} onClick={() => hold?.(next.id)}>
              Now {next.name}
            </button>
          )}
        </div>
      )}
      {show.stage === 'result' && <Journey chain={show} />}
      <div className={styles.thread}>
        {show.entries.map((entry, i) => (
          <Card
            key={`${show.chain}:${i}`}
            entry={entry}
            index={i}
            find={find}
            replayMs={show.stage === 'reveal' && i === show.entries.length - 1 ? 3500 : 0}
            counted={show.stage === 'result'}
            best={show.stage === 'result' && most > 0 && entry.votes === most}
            picked={voting && myVote === i}
            onPick={voting && entry.by !== me.id ? () => send({ type: 'vote', entry: i }) : undefined}
            disabled={busy}
          />
        ))}
        {show.stage === 'reveal' && show.entries.length < show.length && <p className={styles.more}>and then...</p>}
        <div ref={end} />
      </div>
    </div>
  );
}

function Done({ view, room }: Props) {
  const find = lookup(room.players);
  const [open, setOpen] = useState(0);
  const chain = view.chains[open];
  useEffect(() => {
    cheer('--hot');
  }, []);
  return (
    <div className={styles.stack}>
      <p className={styles.eyebrow}>Final score</p>
      <h2 className={styles.heading}>{winnerLine(view, find)}</h2>
      <Ladder view={view} players={room.players} />
      {chain && (
        <>
          <h3 className={styles.subheading}>Look back at a chain</h3>
          <div className={styles.picker} role="tablist">
            {view.chains.map((each, i) => (
              <button key={i} type="button" role="tab" aria-selected={i === open} className={i === open ? styles.chosen : undefined} onClick={() => setOpen(i)}>
                {each.ownerName}
              </button>
            ))}
          </div>
          <Journey chain={chain} />
          <div className={styles.thread} key={open}>
            {chain.entries.map((entry, i) => (
              <Card key={i} entry={entry} index={i} find={find} counted />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** The phone: your step of the chain, then the show and the vote. */
export default function Phone(props: Props) {
  const { view } = props;
  return (
    <div className={styles.game} data-phase={view.phase}>
      {view.phase === 'play' && <Play {...props} />}
      {view.phase === 'show' && view.show && <Show {...props} />}
      {view.phase === 'done' && <Done {...props} />}
    </div>
  );
}
