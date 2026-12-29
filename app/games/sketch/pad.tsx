'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './sketch.module.scss';
import { INKS, Ink, Op, SIZES, UNITS, createInk } from './ink';
import { Sender, createSender, fetchDrawing } from './live';

const INK_NAMES = ['White', 'Green', 'Pink', 'Blue', 'Orange', 'Purple'];
const SIZE_NAMES = ['Fine', 'Medium', 'Fat'];
const MIN_MOVE = 4; // pad units: closer points than this add nothing

type Props = { code: string; pen: string; sheet: string; onLost: () => void };

/** The artist's pad: draw with a finger, and every stroke is sent to the other screens. */
export function Pad({ code, pen, sheet, onLost }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ink = useRef<Ink | null>(null);
  const sender = useRef<Sender | null>(null);
  const stroke = useRef<{ id: number; pointer: number; x: number; y: number } | null>(null);
  const mine = useRef<number[]>([]);
  const nextId = useRef(1);
  const lost = useRef(onLost);
  useEffect(() => {
    lost.current = onLost;
  }, [onLost]);
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);
  const [count, setCount] = useState(0);
  const [sure, setSure] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const made = createInk(canvas.current!);
    ink.current = made;
    let cancelled = false;
    // If the artist's phone reloads mid-turn, pick the drawing up where it was.
    fetchDrawing(sheet)
      .catch(() => [])
      .then((batches) => {
        if (cancelled) return;
        for (const [, , ops] of batches) {
          for (const op of ops) {
            made.draw(op);
            if (op[0] === 's') {
              nextId.current = Math.max(nextId.current, (op[1] as number) + 1);
              if (!mine.current.includes(op[1] as number)) mine.current.push(op[1] as number);
            } else if (op[0] === 'u') mine.current = mine.current.filter((id) => id !== op[1]);
            else mine.current = [];
          }
        }
        setCount(mine.current.length);
        sender.current = createSender(code, pen, batches.length ? batches[batches.length - 1][0] + 1 : 1, () => lost.current());
        setReady(true);
      });
    return () => {
      cancelled = true;
      sender.current?.stop();
      made.destroy();
    };
  }, [code, pen, sheet]);

  const apply = (op: Op) => {
    ink.current?.draw(op, true);
    sender.current?.push(op);
  };

  const spot = (event: { clientX: number; clientY: number }) => {
    const box = canvas.current!.getBoundingClientRect();
    const clamp = (value: number) => Math.max(0, Math.min(UNITS, Math.round(value * UNITS)));
    return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
  };

  const down = (event: React.PointerEvent) => {
    if (!ready || stroke.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    canvas.current!.setPointerCapture?.(event.pointerId);
    const { x, y } = spot(event);
    stroke.current = { id: nextId.current++, pointer: event.pointerId, x, y };
    mine.current.push(stroke.current.id);
    setCount(mine.current.length);
    setSure(false);
    apply(['s', stroke.current.id, color, size, x, y]);
  };

  const move = (event: React.PointerEvent) => {
    const current = stroke.current;
    if (!current || current.pointer !== event.pointerId) return;
    // Phones report finger positions in bunches; taking them all keeps fast curves round.
    const native = event.nativeEvent as PointerEvent;
    const samples = native.getCoalescedEvents?.() || [];
    const coords: number[] = [];
    for (const sample of samples.length ? samples : [native]) {
      const { x, y } = spot(sample);
      if (Math.hypot(x - current.x, y - current.y) < MIN_MOVE) continue;
      coords.push(x, y);
      current.x = x;
      current.y = y;
    }
    if (coords.length) apply(['s', current.id, color, size, ...coords]);
  };

  const up = (event: React.PointerEvent) => {
    if (stroke.current?.pointer === event.pointerId) stroke.current = null;
  };

  const undo = () => {
    const id = mine.current.pop();
    if (id === undefined) return;
    setCount(mine.current.length);
    apply(['u', id]);
  };

  const clear = () => {
    if (!sure) {
      setSure(true);
      setTimeout(() => setSure(false), 2500);
      return;
    }
    mine.current = [];
    setCount(0);
    setSure(false);
    apply(['c']);
  };

  return (
    <div className={styles.easel}>
      <div className={`${styles.pad} ${styles.drawing}`}>
        <canvas
          ref={canvas}
          className={styles.canvas}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          aria-label="Your drawing pad"
        />
        {!count && ready && <p className={styles.padHint}>Draw here with your finger</p>}
      </div>
      <div className={styles.tools}>
        <div className={styles.inks} role="radiogroup" aria-label="Colour">
          {Array.from({ length: INKS }, (_, i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={color === i}
              aria-label={INK_NAMES[i]}
              className={`${styles.inkButton} ${color === i ? styles.chosen : ''}`}
              style={{ ['--swatch' as any]: `var(--ink${i})` }}
              onClick={() => setColor(i)}
            />
          ))}
        </div>
        <div className={styles.toolRow}>
          <div className={styles.sizes} role="radiogroup" aria-label="Pen size">
            {SIZES.map((_, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={size === i}
                aria-label={SIZE_NAMES[i]}
                className={`${styles.sizeButton} ${size === i ? styles.chosen : ''}`}
                onClick={() => setSize(i)}
              >
                <i style={{ width: 6 + i * 7, height: 6 + i * 7, background: `var(--ink${color})` }} />
              </button>
            ))}
          </div>
          <button type="button" className={styles.tool} onClick={undo} disabled={!count}>
            Undo
          </button>
          <button type="button" className={`${styles.tool} ${sure ? styles.danger : ''}`} onClick={clear} disabled={!count}>
            {sure ? 'Wipe it?' : 'Clear'}
          </button>
        </div>
      </div>
    </div>
  );
}
