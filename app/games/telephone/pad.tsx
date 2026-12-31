'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './telephone.module.scss';
import { useKeeper, useSaved } from '../sketch/draft';
import { Ink, Op, createInk } from '../sketch/ink';
import { usePen } from '../sketch/pen';
import { Tools } from '../sketch/tools';

const MAX_STROKES = 380;
const MAX_NUMBERS = 28000;

type Saved = { ops: Op[]; color: number; size: number };

type Props = {
  /** Which drawing this is. If the page is loaded again, the drawing with the same name comes back. */
  name: string;
  /** Called with the drawing so far, one entry per stroke, whenever a stroke starts or is taken away. The list keeps growing as the stroke does. */
  onChange(strokes: Op[]): void;
  locked?: boolean;
};

/** A pad to draw on with a finger. Nothing leaves the phone until the drawing is sent. */
export function Pad({ name, onChange, locked = false }: Props) {
  const saved = useSaved<Saved>(name);
  const strokes = useRef<Op[]>(saved?.ops || []);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ink = useRef<Ink | null>(null);
  const nextId = useRef(1 + Math.max(0, ...(saved?.ops || []).map((op) => op[1] as number)));
  const numbers = useRef((saved?.ops || []).reduce((sum, op) => sum + op.length, 0));
  const [color, setColor] = useState(saved?.color ?? 0);
  const [size, setSize] = useState(saved?.size ?? 1);
  const [count, setCount] = useState(saved?.ops.length || 0);
  const pens = useRef({ color, size });
  useEffect(() => {
    pens.current = { color, size };
  }, [color, size]);
  const keeper = useKeeper(name, () => (strokes.current.length ? { ops: strokes.current, ...pens.current } : null));

  useEffect(() => {
    const made = createInk(canvas.current!);
    ink.current = made;
    if (strokes.current.length) {
      strokes.current.forEach((op) => made.draw(op));
      onChange(strokes.current);
    }
    return () => made.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counted = () => {
    setCount(strokes.current.length);
    onChange(strokes.current);
    keeper.current?.changed();
  };

  const pen = usePen({
    canvas,
    ink,
    ready: !locked,
    start(x, y) {
      if (strokes.current.length >= MAX_STROKES || numbers.current >= MAX_NUMBERS) return false;
      const op: Op = ['s', nextId.current++, color, size, x, y];
      strokes.current.push(op);
      numbers.current += op.length;
      counted();
      ink.current?.draw(op.slice(), true);
      return true;
    },
    more(coords) {
      const op = strokes.current[strokes.current.length - 1];
      if (op.length > 3000 || numbers.current >= MAX_NUMBERS) return;
      op.push(...coords);
      numbers.current += coords.length;
      keeper.current?.changed();
      ink.current?.draw([...op.slice(0, 4), ...coords], true);
    },
    drop: () => undo(),
  });

  const undo = () => {
    const op = strokes.current.pop();
    if (!op) return;
    numbers.current -= op.length;
    counted();
    ink.current?.draw(['u', op[1]], true);
  };

  const clear = () => {
    strokes.current = [];
    numbers.current = 0;
    counted();
    ink.current?.draw(['c'], true);
  };

  return (
    <div className={styles.easel}>
      <div className={`${styles.pad} ${styles.drawing}`}>
        <canvas ref={canvas} className={styles.canvas} {...pen.handlers} aria-label="Your drawing pad" />
        {!count && <p className={styles.padHint}>Draw here with your finger</p>}
      </div>
      <Tools color={color} onColor={setColor} size={size} onSize={setSize} pen={pen} canvas={canvas} empty={!count} onUndo={undo} onClear={clear} />
    </div>
  );
}
