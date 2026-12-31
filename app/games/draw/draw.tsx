'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MAX_NUMBERS, MAX_STROKES, MAX_TITLE } from '../../../lib/games/drawings';
import games from '../games.module.scss';
import { api, sendJson, showError } from '../guess-who/api';
import { confetti, tellDots } from '../guess-who/effects';
import { FamilyGate } from '../kit/gate';
import { Who, WhoBar, WhoFace, WhoGate, joinBody, useWho, whoKey, whoName } from '../kit/who';
import { useKeeper, useSaved, writeDraft } from '../sketch/draft';
import { Ink, Op, createInk } from '../sketch/ink';
import { usePen } from '../sketch/pen';
import { Tools } from '../sketch/tools';
import pad from '../sketch/sketch.module.scss';
import styles from './draw.module.scss';
import { Drawing, Stroke, keepStrokes, loadStrokes, paint } from './drawings';

const SHOWN = 12;

/** Draw something on a phone, and it goes up on the TV's screensaver with the artist's face. */
export default function Draw() {
  return (
    <div className={`${games.page} ${styles.studio}`}>
      <h1 className={games.title}>Draw</h1>
      <FamilyGate>
        <WhoGate>
          <WhoBar />
          <Studio />
        </WhoGate>
      </FamilyGate>
    </div>
  );
}

/** A drawing that wasn't sent yet, and whose it is. */
type Saved = { artist: string; title: string; color: number; size: number; strokes: Stroke[] };
const DRAFT = 'tv';

function Studio() {
  const [who] = useWho();
  const saved = useSaved<Saved>(DRAFT);
  const [artistKey, setArtistKey] = useState(saved?.artist || '');
  const [drawings, setDrawings] = useState<Drawing[] | null>(null);

  const load = useCallback(() => api<{ drawings: Drawing[] }>('/drawings').then((result) => setDrawings(result.drawings), showError), []);
  useEffect(() => {
    load();
  }, [load]);

  if (!who?.length) return null;
  const artist = who.find((one) => whoKey(one) === artistKey) || who[0];

  return (
    <>
      <p className={styles.lead}>Draw anything. Send it, and it goes up on the TV with your face next to it.</p>
      {who.length > 1 && (
        <div className={styles.artists} role="radiogroup" aria-label="Who is drawing?">
          <span>Who&apos;s drawing?</span>
          {who.map((one) => (
            <button key={whoKey(one)} type="button" role="radio" aria-checked={one === artist} className={one === artist ? styles.me : undefined} onClick={() => setArtistKey(whoKey(one))}>
              <WhoFace who={one} />
              {whoName(one)}
            </button>
          ))}
        </div>
      )}
      <Easel
        artist={artist}
        // Only for whoever made it: someone else may have picked up the phone since.
        saved={saved?.artist === whoKey(artist) ? saved : null}
        onSent={(drawing) => {
          setDrawings((now) => [drawing, ...(now || [])]);
          load();
        }}
      />
      <Wall drawings={drawings} onRemoved={(id) => setDrawings((now) => now && now.filter((drawing) => drawing.id !== id))} />
    </>
  );
}

type Line = { id: number; stroke: Stroke };

/** Drops every other point from the longest lines until the drawing is small enough to send. */
function slim(strokes: Stroke[]) {
  let lines = strokes;
  for (let pass = 0; pass < 6 && lines.reduce((sum, line) => sum + line.length, 0) > MAX_NUMBERS; pass++) {
    lines = lines.map((line) => (line.length < 40 ? line : line.filter((_, i) => i < 2 || i >= line.length - 2 || ((i - 2) >> 1) % 2 === 0)));
  }
  return lines;
}

/** The pad, its pens, and the button that sends the drawing to the TV. */
function Easel({ artist, saved, onSent }: { artist: Who; saved: Saved | null; onSent: (drawing: Drawing) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ink = useRef<Ink | null>(null);
  const lines = useRef<Line[]>((saved?.strokes || []).map((stroke, i) => ({ id: i + 1, stroke })));
  const nextId = useRef((saved?.strokes.length || 0) + 1);
  const [color, setColor] = useState(saved?.color ?? 1);
  const [size, setSize] = useState(saved?.size ?? 1);
  const [count, setCount] = useState(saved?.strokes.length || 0);
  const [title, setTitle] = useState(saved?.title || '');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Drawing | null>(null);

  useEffect(() => {
    const made = createInk(canvas.current!);
    ink.current = made;
    for (const { id, stroke } of lines.current) made.draw(['s', id, ...stroke]);
    return () => made.destroy();
  }, []);

  const rest = useRef({ artist: whoKey(artist), title, color, size });
  const done = useRef(false); // it's on the TV, so there's nothing left to bring back
  const keeper = useKeeper(DRAFT, () => (lines.current.length && !done.current ? { ...rest.current, strokes: lines.current.map((line) => line.stroke) } : null));
  const by = whoKey(artist);
  useEffect(() => {
    rest.current = { artist: by, title, color, size };
    if (lines.current.length) keeper.current?.changed();
  }, [by, title, color, size, keeper]);

  const apply = (op: Op) => {
    ink.current?.draw(op, true);
    keeper.current?.changed();
  };

  const pen = usePen({
    canvas,
    ink,
    ready: !sent && !busy,
    start(x, y) {
      const line = { id: nextId.current++, stroke: [color, size, x, y] };
      lines.current.push(line);
      setCount(lines.current.length);
      apply(['s', line.id, color, size, x, y]);
      return true;
    },
    more(coords) {
      const line = lines.current[lines.current.length - 1];
      line.stroke.push(...coords);
      apply(['s', line.id, line.stroke[0], line.stroke[1], ...coords]);
    },
    drop: () => undo(),
  });

  const undo = () => {
    const line = lines.current.pop();
    if (!line) return;
    setCount(lines.current.length);
    apply(['u', line.id]);
  };

  const wipe = () => {
    lines.current = [];
    setCount(0);
    apply(['c']);
  };

  const send = async () => {
    if (!lines.current.length || busy) return;
    if (lines.current.length > MAX_STROKES) return showError(new Error('That drawing has too many separate lines for the TV. Undo a few and send it again.'));
    setBusy(true);
    try {
      const strokes = slim(lines.current.map((line) => line.stroke));
      const { drawing } = await api<{ drawing: Drawing }>('/drawings', sendJson('POST', { ...joinBody(artist), title: title.trim(), strokes }));
      keepStrokes(drawing.id, strokes);
      done.current = true;
      writeDraft(DRAFT, null);
      pen.showAll();
      setSent(drawing);
      onSent(drawing);
      ink.current?.celebrate(color);
      confetti(['--accent', '--hot', '--strong'], 70);
      tellDots({ type: 'burst', x: window.innerWidth / 2, y: window.innerHeight / 3, color: '--accent', strength: 0.6 });
    } catch (error) {
      showError(error);
    }
    setBusy(false);
  };

  const again = () => {
    done.current = false;
    wipe();
    setTitle('');
    setSent(null);
  };

  return (
    <div className={`${pad.easel} ${styles.easel}`}>
      <div className={`${pad.pad} ${sent ? styles.framed : pad.drawing}`}>
        <canvas ref={canvas} className={pad.canvas} {...pen.handlers} aria-label="Your drawing pad" />
        {!count && <p className={pad.padHint}>Draw here with your finger</p>}
        <span className={styles.signature}>
          <WhoFace who={artist} />
          {whoName(artist)}
        </span>
      </div>

      {sent ? (
        <div className={styles.sent} role="status">
          <strong>It&apos;s on its way to the TV!</strong>
          <p>Look up: it gets drawn again on the big screen, usually within half a minute, whenever no game is being played.</p>
          <button type="button" className={games.primary} onClick={again}>
            Draw another
          </button>
        </div>
      ) : (
        <>
          <Tools color={color} onColor={setColor} size={size} onSize={setSize} pen={pen} canvas={canvas} empty={!count} onUndo={undo} onClear={wipe} />
          <input
            className={games.input}
            aria-label="What is it? You can leave this empty."
            placeholder="What is it? (if you like)"
            value={title}
            maxLength={MAX_TITLE}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => setTitle(event.target.value)}
          />
          <button type="button" className={`${games.primary} ${styles.send} ${count ? games.ready : ''}`} disabled={!count || busy} onClick={send}>
            {busy ? 'Sending...' : 'Send to the TV'}
          </button>
        </>
      )}
    </div>
  );
}

/** What is on the TV now, newest first. Anyone can take a drawing down. */
function Wall({ drawings, onRemoved }: { drawings: Drawing[] | null; onRemoved: (id: string) => void }) {
  const [all, setAll] = useState(false);
  if (!drawings) return null;
  return (
    <section className={styles.wall}>
      <h2>On the TV</h2>
      {drawings.length ? (
        <>
          <ul>
            {(all ? drawings : drawings.slice(0, SHOWN)).map((drawing) => (
              <Framed key={drawing.id} drawing={drawing} onRemoved={onRemoved} />
            ))}
          </ul>
          {!all && drawings.length > SHOWN && (
            <button type="button" className={games.textButton} onClick={() => setAll(true)}>
              Show all {drawings.length}
            </button>
          )}
        </>
      ) : (
        <p className={games.hint}>Nothing yet. Yours can be the first.</p>
      )}
      <p className={games.hint}>
        The TV shows these while no game is being played, the newest {drawings.length > 30 ? 'sixty' : 'ones'} in turn. <Link href="/tv">Open the TV screen</Link>
      </p>
    </section>
  );
}

function Framed({ drawing, onRemoved }: { drawing: Drawing; onRemoved: (id: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [sure, setSure] = useState(false);

  useEffect(() => {
    let gone = false;
    loadStrokes(drawing.id).then(
      (strokes) => gone || (canvas.current && paint(canvas.current, strokes)),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [drawing.id]);

  const remove = async () => {
    if (!sure) {
      setSure(true);
      setTimeout(() => setSure(false), 3000);
      return;
    }
    try {
      await api(`/drawings/${drawing.id}`, { method: 'DELETE' });
    } catch (error: any) {
      // Someone else already took it down, which is what was wanted.
      if (error.status !== 404) return showError(error);
    }
    onRemoved(drawing.id);
  };

  const who: Who = drawing.by ? { person: drawing.by } : { guest: drawing.name };
  return (
    <li>
      <canvas ref={canvas} role="img" aria-label={drawing.title ? `${drawing.title}, by ${drawing.name}` : `A drawing by ${drawing.name}`} />
      <span className={styles.plaque}>
        <WhoFace who={who} />
        <span>
          {drawing.title && <strong>{drawing.title}</strong>}
          {drawing.name}
        </span>
      </span>
      <button type="button" className={`${styles.remove} ${sure ? styles.sure : ''}`} onClick={remove}>
        {sure ? 'Take it down?' : 'Remove'}
      </button>
    </li>
  );
}
