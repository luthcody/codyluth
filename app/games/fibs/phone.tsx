'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FibsView, MAX_ANSWER } from '../../../lib/games/fibs/game';
import { PhoneProps, api, deviceToken, tellDots } from '../kit';
import styles from './fibs.module.scss';
import { Avatar, Booths, Fuse, Letters, cx, listNames, usePhotos } from './parts';
import Polygraph from './polygraph';
import Stage from './stage';

/**
 * The shared pieces are sized in --u, a hundredth of the width they have to fill. On a TV
 * the games base sets it; on a phone this does, for whatever room the page gives the game.
 */
function useUnit() {
  const watching = useRef<ResizeObserver | null>(null);
  return useCallback((element: HTMLDivElement | null) => {
    watching.current?.disconnect();
    if (!element) return;
    const set = () => element.style.setProperty('--u', `${element.clientWidth / 100}px`);
    set();
    if (typeof ResizeObserver === 'undefined') return;
    watching.current = new ResizeObserver(set);
    watching.current.observe(element);
  }, []);
}

type Mine = FibsView['mine'][number];
type Send = PhoneProps<FibsView>['send'];

/** Family Fibs on a phone: where the truths, the fibs and the votes are typed and tapped. */
export default function Phone({ view, room, me, mine, send, busy }: PhoneProps<FibsView>) {
  const photo = usePhotos(room.players);
  // When several people share this phone it goes from hand to hand, and `turn` is whose hands.
  const [turn, setTurn] = useState(me.id);
  useEffect(() => setTurn(me.id), [me.id]);
  const holder = mine.find((m) => m.id === turn) || me;
  const sharing = mine.length > 1;
  const my = view.mine.find((m) => m.id === holder.id);
  const act: Send = (action) => send(action, holder.id);
  const subject = view.players.find((p) => p.id === view.subject) || null;
  const [answering, setAnswering] = useState(false);
  const measure = useUnit();

  // The site's floating dots blush while people are fibbing.
  const mood = view.phase === 'fib' || view.phase === 'sort' || view.phase === 'vote' ? '--hot' : null;
  useEffect(() => {
    tellDots({ type: 'tint', color: mood });
    return () => {
      tellDots({ type: 'tint', color: null });
    };
  }, [mood]);

  // Once everyone has fibbed, the answers that mean the same are put together before the vote.
  // Every phone asks for that, the game listens to the first, and it moves on by itself if none gets through.
  const sorting = view.phase === 'sort';
  useEffect(() => {
    if (!sorting) return;
    const token = deviceToken(room.code);
    if (token) api(`/fibs/${room.code}/sort`, { method: 'POST', headers: { 'x-player': token } }).catch(() => undefined);
  }, [sorting, view.round, room.code]);

  // Each part of the game starts at the top of the page, and with a fresh choice to make.
  useEffect(() => {
    window.scrollTo(0, 0);
    setAnswering(false);
  }, [view.phase, view.round, holder.id]);

  if (!my) return null;
  if (view.phase === 'reveal' || view.phase === 'over') {
    return (
      <div className={styles.phone} ref={measure}>
        <Stage view={view} room={room} size="phone" me={holder.id} />
        {view.phase === 'reveal' && !my.truth && <LateOffer onOpen={() => setAnswering(true)} open={answering} my={my} send={act} busy={busy} />}
      </div>
    );
  }

  // Who else on this phone still has something to do. The subject of the round never does.
  const alsoHere = view.players.filter((p) => p.id !== holder.id && mine.some((m) => m.id === p.id) && !p.done);
  const meDone = view.players.find((p) => p.id === holder.id)?.done;
  const next = meDone ? alsoHere[0] : null;
  const waitingFor = view.players.filter((p) => !p.done && !p.away && p.id !== view.subject).map((p) => p.name);

  let body: React.ReactNode;
  if (next) {
    // Nothing the last person typed or tapped stays on screen for the next one.
    body = (
      <section className={cx(styles.card, styles.handOver)} key={next.id}>
        <p className={styles.kicker}>Next on this phone</p>
        <h2 className={styles.cardTitle}>
          <Letters text="Pass the phone" />
        </h2>
        <div className={styles.about}>
          <Avatar player={next} person={photo(next)} />
          <p className={styles.phoneQuestion}>{next.name}, you&apos;re up.</p>
        </div>
        <button type="button" className={styles.go} onClick={() => setTurn(next.id)}>
          I&apos;m {next.name}
        </button>
      </section>
    );
  } else if (view.phase === 'confess') {
    body = my.truth ? (
      <OnRecord my={my} hide={sharing} />
    ) : (
      <Confess key={holder.id} my={my} send={act} busy={busy} name={sharing ? holder.name : null} />
    );
  } else if (view.phase === 'sort') {
    body = (
      <section className={cx(styles.card, styles.done)}>
        <p className={cx(styles.kicker, styles.sorting)}>
          Shuffling the answers<i>.</i>
          <i>.</i>
          <i>.</i>
        </p>
        <p className={styles.phoneQuestion}>{view.question}</p>
        <p className={styles.hint}>{my.subject ? 'Yours is in the pile. Get your poker face ready.' : 'All the fibs are in. The vote is next.'}</p>
      </section>
    );
  } else if (my.subject) {
    body = <AboutYou my={my} question={view.question} voting={view.phase === 'vote'} />;
  } else if (view.phase === 'fib') {
    body = (
      <WriteFib key={`${holder.id}-${view.round}`} view={view} my={my} send={act} busy={busy} subject={subject} photo={photo} name={sharing ? holder.name : null} />
    );
  } else if (sharing && my.vote) {
    body = (
      <section className={cx(styles.card, styles.done)}>
        <p className={styles.kicker}>Everyone on this phone has voted</p>
        <p className={styles.phoneQuestion}>{view.question}</p>
        <p className={styles.hint}>Poker faces, all of you.</p>
      </section>
    );
  } else {
    body = <Vote key={`${holder.id}-${view.round}`} view={view} my={my} send={act} busy={busy} name={sharing ? holder.name : null} />;
  }

  return (
    <div className={styles.phone} data-phase={view.phase} ref={measure}>
      <header className={styles.phoneTop}>
        <span className={styles.round}>
          {view.phase === 'confess' ? 'Before we start' : `Round ${view.round} of ${Math.max(view.rounds, view.round)}`}
        </span>
        {view.phase !== 'sort' && <Fuse room={room} from={view.startedAt} until={view.deadline} />}
      </header>

      {body}

      {(meDone || my.subject) && !next && view.phase !== 'confess' && view.phase !== 'sort' && (
        <div className={styles.waiting}>
          <Booths
            players={view.players}
            photo={photo}
            doneLabel={view.phase === 'fib' ? 'Fib filed' : 'Voted'}
            skip={view.subject}
            me={holder.id}
          />
        </div>
      )}
      {meDone && !next && view.phase === 'confess' && (
        <div className={styles.waiting}>
          <p className={styles.kicker}>{waitingFor.length ? `Waiting for ${listNames(waitingFor)}` : 'Here we go'}</p>
          <Booths players={view.players} photo={photo} doneLabel="On record" me={holder.id} />
        </div>
      )}

      {view.phase !== 'confess' && !my.truth && !next && <LateOffer onOpen={() => setAnswering(true)} open={answering} my={my} send={act} busy={busy} />}
    </div>
  );
}

/** For someone who joined after the game began: answer a question now and get a round later. */
function LateOffer({ open, onOpen, my, send, busy }: { open: boolean; onOpen: () => void; my: Mine; send: Send; busy: boolean }) {
  if (open) return <Confess my={my} send={send} busy={busy} name={null} late />;
  return (
    <button type="button" className={styles.lateOffer} onClick={onOpen}>
      <b>Want a round about you?</b>
      <span>Answer one question and you&apos;re in.</span>
    </button>
  );
}

function Confess({ my, send, busy, name, late }: { my: Mine; send: Send; busy: boolean; name: string | null; late?: boolean }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [jolt, setJolt] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const question = my.offers.find((o) => o.id === picked);

  // New questions arrived, so the old choice is gone.
  useEffect(() => {
    if (picked && !my.offers.some((o) => o.id === picked)) setPicked(null);
  }, [my.offers, picked]);
  useEffect(() => {
    if (picked) input.current?.focus();
  }, [picked]);

  return (
    <section className={styles.card}>
      <p className={styles.kicker}>{name ? `${name}, eyes only` : late ? 'Jump in' : 'Your eyes only'}</p>
      <h2 className={styles.cardTitle}>
        <Letters text="Tell the truth" />
      </h2>
      <p className={styles.hint}>
        Pick a question and answer it honestly. Later everyone else will make up fake answers, and the room has to find yours.
      </p>

      <ul className={styles.offers}>
        {my.offers.map((offer, i) => (
          <li key={offer.id} style={{ animationDelay: `${i * 90}ms` }}>
            <button
              type="button"
              className={cx(styles.offer, picked === offer.id && styles.offerOn, picked && picked !== offer.id && styles.offerOff)}
              aria-pressed={picked === offer.id}
              onClick={() => setPicked(offer.id)}
            >
              {offer.you}
            </button>
          </li>
        ))}
      </ul>

      {question ? (
        <form
          className={styles.answer}
          onSubmit={(event) => {
            event.preventDefault();
            send({ type: 'confess', questionId: question.id, text });
          }}
        >
          <Polygraph className={styles.answerTrace} nerves={0.05} jolt={jolt} />
          <textarea
            ref={input}
            className={styles.input}
            rows={2}
            maxLength={MAX_ANSWER}
            placeholder="The honest answer"
            aria-label={question.you}
              value={text}
            onChange={(event) => {
              setText(event.target.value.replace(/\n/g, ' '));
              setJolt((n) => n + 1);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className={styles.answerFoot}>
            <span className={styles.count}>
              {text.length}/{MAX_ANSWER}
            </span>
            <button className={styles.go} disabled={busy || !text.trim()}>
              Put it on record
            </button>
          </div>
          <p className={styles.tip}>Keep it short. A few words are hardest to tell from a fib.</p>
        </form>
      ) : (
        <button type="button" className={styles.swap} disabled={busy} onClick={() => send({ type: 'swap' })}>
          Give me different questions
        </button>
      )}
    </section>
  );
}

function OnRecord({ my, hide }: { my: Mine; hide?: boolean }) {
  return (
    <section className={cx(styles.card, styles.done, styles.sworn)}>
      <span className={styles.seal} aria-hidden="true">
        <span>On record</span>
      </span>
      <h2 className={styles.cardTitle}>Sworn in</h2>
      <p className={styles.hint}>Your answer is locked away. Don&apos;t tell anyone, and practise your straight face.</p>
      {!hide && <Peek label="Show my answer" question={my.truth!.question} text={my.truth!.text} />}
    </section>
  );
}

/** The player's own truth, kept covered so the person beside them can't read it. */
function Peek({ label, question, text }: { label: string; question: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.peek}>
      <button type="button" className={styles.swap} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide it' : label}
      </button>
      {open && (
        <p className={styles.peekText}>
          <small>{question}</small>
          {text}
        </p>
      )}
    </div>
  );
}

function AboutYou({ my, question, voting }: { my: Mine; question: string | null; voting: boolean }) {
  return (
    <section className={cx(styles.card, styles.aboutYou)}>
      <p className={styles.kicker}>This one is about you</p>
      <h2 className={styles.cardTitle}>
        <Letters text={voting ? 'Poker face' : 'Sit back'} />
      </h2>
      <p className={styles.phoneQuestion}>{question}</p>
      <p className={styles.hint}>
        {voting
          ? 'They are choosing now. Don’t smile, don’t nod, don’t help. You score for every person who gets it wrong.'
          : 'Everyone else is inventing answers. Yours is already in the mix.'}
      </p>
      {my.truth && <Peek label="Remind me what I said" question={my.truth.question} text={my.truth.text} />}
    </section>
  );
}

function WriteFib({
  view,
  my,
  send,
  busy,
  subject,
  photo,
  name,
}: {
  view: FibsView;
  my: Mine;
  send: Send;
  busy: boolean;
  subject: FibsView['players'][number] | null;
  photo: ReturnType<typeof usePhotos>;
  /** Whose turn it is, when the phone is shared. Their fib is then kept off the screen afterwards. */
  name: string | null;
}) {
  const [text, setText] = useState(my.fib || '');
  const [editing, setEditing] = useState(!my.fib);
  const [jolt, setJolt] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  // The harder you type, the more the needle shakes.
  const nerves = Math.min(1, 0.15 + text.length / 45);

  useEffect(() => {
    if (editing) input.current?.focus({ preventScroll: true });
  }, [editing]);

  const head = (
    <div className={styles.about}>
      {subject && <Avatar player={subject} person={photo(subject)} />}
      <p className={styles.phoneQuestion}>{view.question}</p>
    </div>
  );

  if (my.fib && !editing) {
    return (
      <section className={cx(styles.card, styles.done)}>
        {head}
        <p className={styles.kicker}>Your fib is filed</p>
        {name ? (
          <p className={styles.hint}>Everyone on this phone has filed one. No peeking at each other&apos;s.</p>
        ) : (
          <>
            <p className={cx(styles.slip, styles.mySlip)}>
              <span className={styles.slipText}>{my.fib.toUpperCase()}</span>
            </p>
            <button type="button" className={styles.swap} onClick={() => setEditing(true)}>
              Change it
            </button>
          </>
        )}
      </section>
    );
  }

  return (
    <section className={styles.card}>
      {name && <p className={styles.kicker}>{name}, your turn</p>}
      {head}
      <form
        className={styles.answer}
        onSubmit={async (event) => {
          event.preventDefault();
          if (await send({ type: 'fib', text })) setEditing(false);
        }}
      >
        <Polygraph className={styles.answerTrace} nerves={nerves} jolt={jolt} />
        <textarea
          ref={input}
          className={styles.input}
          rows={2}
          maxLength={MAX_ANSWER}
          placeholder="A lie that sounds true"
          aria-label="Your fib"
          value={text}
          onChange={(event) => {
            setText(event.target.value.replace(/\n/g, ' '));
            setJolt((n) => n + 1);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className={styles.answerFoot}>
          <span className={styles.count}>
            {text.length}/{MAX_ANSWER}
          </span>
          <button className={styles.go} disabled={busy || !text.trim()}>
            File my fib
          </button>
        </div>
        <p className={styles.tip}>You score every time someone picks your fib as the truth.</p>
      </form>
    </section>
  );
}

function Vote({ view, my, send, busy, name }: { view: FibsView; my: Mine; send: Send; busy: boolean; name: string | null }) {
  // Shows the tap straight away, before the game has answered.
  const [tapped, setTapped] = useState<string | null>(null);
  const chosen = tapped ?? my.vote;
  return (
    <section className={styles.card}>
      <p className={styles.kicker}>{name ? `${name}, one of these is true` : 'One of these is true'}</p>
      <p className={styles.phoneQuestion}>{view.question}</p>
      <ol className={styles.ballot}>
        {view.options!.map((option, i) => {
          const own = option.id === my.ownOption;
          return (
            <li key={option.id} style={{ animationDelay: `${i * 70}ms` }}>
              <button
                type="button"
                className={cx(styles.slip, styles.choice, chosen === option.id && styles.choiceOn, own && styles.choiceOwn)}
                style={{ '--tilt': `${((i * 37) % 3) - 1}deg` } as React.CSSProperties}
                disabled={own || busy}
                aria-pressed={chosen === option.id}
                onClick={async () => {
                  setTapped(option.id);
                  if (!(await send({ type: 'vote', optionId: option.id }))) setTapped(null);
                }}
              >
                <span className={styles.slipNumber}>{String(i + 1).padStart(2, '0')}</span>
                <span className={styles.slipText}>{option.text}</span>
                {own && <span className={styles.credit}>Your fib</span>}
                {chosen === option.id && <span className={styles.pick}>My pick</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <p className={styles.tip}>{chosen ? 'You can change your mind until everyone has voted.' : 'Tap the one you believe.'}</p>
    </section>
  );
}
