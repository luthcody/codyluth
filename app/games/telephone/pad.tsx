'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './telephone.module.scss';
import { INKS, Ink, Op, SIZES, UNITS, createInk } from '../sketch/ink';

const INK_NAMES = ['White', 'Green', 'Pink', 'Blue', 'Orange', 'Purple'];
const SIZE_NAMES = ['Fine', 'Medium', 'Fat'];
const MIN_MOVE = 4; // pad units: closer points than this add nothing
const MAX_STROKES = 380;
const MAX_NUMBERS = 28000;

type Props = {
  /** Called with the drawing so far, one entry per stroke, whenever a stroke starts or is taken away. The list keeps growing as the stroke does. */
  onChange(strokes: Op[]): void;
  locked?: boolean;
};

/** A pad to draw on with a finger. Nothing leaves the phone until the drawing is sent. */
export function Pad({ onChange, locked = false }: Props) {
  const strokes = useRef<Op[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ink = useRef<Ink | null>(null);
  const stroke = useRef<{ op: Op; pointer: number; x: number; y: number } | null>(null);
  const nextId = useRef(1);
  const numbers = useRef(0);
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);
  const [count, setCount] = useState(0);
  const [sure, setSure] = useState(false);

  useEffect(() => {
    const made = createInk(canvas.current!);
    ink.current = made;
    return () => made.destroy();
  }, []);

  const counted = () => {
    setCount(strokes.current.length);
    onChange(strokes.current);
  };

  const spot = (event: { clientX: number; clientY: number }) => {
    const box = canvas.current!.getBoundingClientRect();
    const clamp = (value: number) => Math.max(0, Math.min(UNITS, Math.round(value * UNITS)));
    return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
  };

  const down = (event: React.PointerEvent) => {
    if (locked || stroke.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if (strokes.current.length >= MAX_STROKES || numbers.current >= MAX_NUMBERS) return;
    event.preventDefault();
    canvas.current!.setPointerCapture?.(event.pointerId);
    const { x, y } = spot(event);
    const id = nextId.current++;
    // A tap is a dot: two points in the same place.
    const op: Op = ['s', id, color, size, x, y];
    stroke.current = { op, pointer: event.pointerId, x, y };
    strokes.current.push(op);
    numbers.current += 6;
    setSure(false);
    counted();
    ink.current?.draw(['s', id, color, size, x, y], true);
  };

  const move = (event: React.PointerEvent) => {
    const current = stroke.current;
    if (!current || current.pointer !== event.pointerId || locked) return;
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
    if (!coords.length || current.op.length > 3000 || numbers.current >= MAX_NUMBERS) return;
    current.op.push(...coords);
    numbers.current += coords.length;
    ink.current?.draw(['s', current.op[1], color, size, ...coords], true);
  };

  const up = (event: React.PointerEvent) => {
    if (stroke.current?.pointer === event.pointerId) stroke.current = null;
  };

  const undo = () => {
    const op = strokes.current.pop();
    if (!op) return;
    numbers.current -= op.length;
    counted();
    ink.current?.draw(['u', op[1]], true);
  };

  const clear = () => {
    if (!sure) {
      setSure(true);
      setTimeout(() => setSure(false), 2500);
      return;
    }
    strokes.current = [];
    numbers.current = 0;
    setSure(false);
    counted();
    ink.current?.draw(['c'], true);
  };

  return (
    <div className={styles.easel}>
      <div className={`${styles.pad} ${styles.drawing}`}>
        <canvas ref={canvas} className={styles.canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Your drawing pad" />
        {!count && <p className={styles.padHint}>Draw here with your finger</p>}
      </div>
      <div className={styles.tools}>
        <div className={styles.inks} role="radiogroup" aria-label="Colour">
          {Array.from({ length: INKS }, (_, i) => (
            <button key={i} type="button" role="radio" aria-checked={color === i} aria-label={INK_NAMES[i]} className={`${styles.inkButton} ${color === i ? styles.chosen : ''}`} style={{ ['--swatch' as any]: `var(--ink${i})` }} onClick={() => setColor(i)} />
          ))}
        </div>
        <div className={styles.toolRow}>
          <div className={styles.sizes} role="radiogroup" aria-label="Pen size">
            {SIZES.map((_, i) => (
              <button key={i} type="button" role="radio" aria-checked={size === i} aria-label={SIZE_NAMES[i]} className={`${styles.sizeButton} ${size === i ? styles.chosen : ''}`} onClick={() => setSize(i)}>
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
