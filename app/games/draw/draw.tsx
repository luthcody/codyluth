'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MAX_NUMBERS, MAX_STROKES, MAX_TITLE } from '../../../lib/games/drawings';
import games from '../games.module.scss';
import { api, sendJson, showError } from '../guess-who/api';
import { confetti, tellDots } from '../guess-who/effects';
import { FamilyGate } from '../kit/gate';
import { Who, WhoBar, WhoFace, WhoGate, joinBody, useWho, whoKey, whoName } from '../kit/who';
import { INKS, Ink, Op, SIZES, UNITS, createInk } from '../sketch/ink';
import pad from '../sketch/sketch.module.scss';
import styles from './draw.module.scss';
import { Drawing, Stroke, keepStrokes, loadStrokes, paint } from './drawings';

const INK_NAMES = ['White', 'Green', 'Pink', 'Blue', 'Orange', 'Purple'];
const SIZE_NAMES = ['Fine', 'Medium', 'Fat'];
const MIN_MOVE = 4; // pad units: closer points than this add nothing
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

function Studio() {
  const [who] = useWho();
  const [artistKey, setArtistKey] = useState('');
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
function Easel({ artist, onSent }: { artist: Who; onSent: (drawing: Drawing) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ink = useRef<Ink | null>(null);
  const lines = useRef<Line[]>([]);
  const current = useRef<{ line: Line; pointer: number; x: number; y: number } | null>(null);
  const nextId = useRef(1);
  const [color, setColor] = useState(1);
  const [size, setSize] = useState(1);
  const [count, setCount] = useState(0);
  const [sure, setSure] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Drawing | null>(null);

  useEffect(() => {
    const made = createInk(canvas.current!);
    ink.current = made;
    return () => made.destroy();
  }, []);

  const apply = (op: Op) => ink.current?.draw(op, true);

  const spot = (event: { clientX: number; clientY: number }) => {
    const box = canvas.current!.getBoundingClientRect();
    const clamp = (value: number) => Math.max(0, Math.min(UNITS, Math.round(value * UNITS)));
    return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
  };

  const down = (event: React.PointerEvent) => {
    if (sent || busy || current.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    canvas.current!.setPointerCapture?.(event.pointerId);
    const { x, y } = spot(event);
    const line = { id: nextId.current++, stroke: [color, size, x, y] };
    current.current = { line, pointer: event.pointerId, x, y };
    lines.current.push(line);
    setCount(lines.current.length);
    setSure(false);
    apply(['s', line.id, color, size, x, y]);
  };

  const move = (event: React.PointerEvent) => {
    const now = current.current;
    if (!now || now.pointer !== event.pointerId) return;
    // Phones report finger positions in bunches; taking them all keeps fast curves round.
    const native = event.nativeEvent as PointerEvent;
    const samples = native.getCoalescedEvents?.() || [];
    const coords: number[] = [];
    for (const sample of samples.length ? samples : [native]) {
      const { x, y } = spot(sample);
      if (Math.hypot(x - now.x, y - now.y) < MIN_MOVE) continue;
      coords.push(x, y);
      now.x = x;
      now.y = y;
    }
    if (!coords.length) return;
    now.line.stroke.push(...coords);
    apply(['s', now.line.id, color, size, ...coords]);
  };

  const up = (event: React.PointerEvent) => {
    if (current.current?.pointer === event.pointerId) current.current = null;
  };

  const undo = () => {
    const line = lines.current.pop();
    if (!line) return;
    setCount(lines.current.length);
    apply(['u', line.id]);
  };

  const wipe = () => {
    lines.current = [];
    current.current = null;
    setCount(0);
    setSure(false);
    apply(['c']);
  };

  const clear = () => {
    if (sure) return wipe();
    setSure(true);
    setTimeout(() => setSure(false), 2500);
  };

  const send = async () => {
    if (!lines.current.length || busy) return;
    if (lines.current.length > MAX_STROKES) return showError(new Error('That drawing has too many separate lines for the TV. Undo a few and send it again.'));
    setBusy(true);
    try {
      const strokes = slim(lines.current.map((line) => line.stroke));
      const { drawing } = await api<{ drawing: Drawing }>('/drawings', sendJson('POST', { ...joinBody(artist), title: title.trim(), strokes }));
      keepStrokes(drawing.id, strokes);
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
    wipe();
    setTitle('');
    setSent(null);
  };

  return (
    <div className={`${pad.easel} ${styles.easel}`}>
      <div className={`${pad.pad} ${sent ? styles.framed : pad.drawing}`}>
        <canvas
          ref={canvas}
          className={pad.canvas}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          aria-label="Your drawing pad"
        />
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
          <div className={pad.tools}>
            <div className={pad.inks} role="radiogroup" aria-label="Colour">
              {Array.from({ length: INKS }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={color === i}
                  aria-label={INK_NAMES[i]}
                  className={`${pad.inkButton} ${color === i ? pad.chosen : ''}`}
                  style={{ '--swatch': `var(--ink${i})` } as React.CSSProperties}
                  onClick={() => setColor(i)}
                />
              ))}
            </div>
            <div className={pad.toolRow}>
              <div className={pad.sizes} role="radiogroup" aria-label="Pen size">
                {SIZES.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={size === i}
                    aria-label={SIZE_NAMES[i]}
                    className={`${pad.sizeButton} ${size === i ? pad.chosen : ''}`}
                    onClick={() => setSize(i)}
                  >
                    <i style={{ width: 6 + i * 7, height: 6 + i * 7, background: `var(--ink${color})` }} />
                  </button>
                ))}
              </div>
              <button type="button" className={pad.tool} onClick={undo} disabled={!count}>
                Undo
              </button>
              <button type="button" className={`${pad.tool} ${sure ? pad.danger : ''}`} onClick={clear} disabled={!count}>
                {sure ? 'Wipe it?' : 'Clear'}
              </button>
            </div>
          </div>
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
