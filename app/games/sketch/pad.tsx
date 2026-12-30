'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './sketch.module.scss';
import { Ink, Op, createInk } from './ink';
import { Sender, createSender, fetchDrawing } from './live';
import { usePen } from './pen';
import { Tools } from './tools';

type Props = { code: string; pen: string; sheet: string; onLost: () => void };

/** The artist's pad: draw with a finger, and every stroke is sent to the other screens. */
export function Pad({ code, pen: key, sheet, onLost }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ink = useRef<Ink | null>(null);
  const sender = useRef<Sender | null>(null);
  const mine = useRef<number[]>([]);
  const nextId = useRef(1);
  const lost = useRef(onLost);
  useEffect(() => {
    lost.current = onLost;
  }, [onLost]);
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);
  const [count, setCount] = useState(0);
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
        sender.current = createSender(code, key, batches.length ? batches[batches.length - 1][0] + 1 : 1, () => lost.current());
        setReady(true);
      });
    return () => {
      cancelled = true;
      sender.current?.stop();
      made.destroy();
    };
  }, [code, key, sheet]);

  const apply = (op: Op) => {
    ink.current?.draw(op, true);
    sender.current?.push(op);
  };

  const pen = usePen({
    canvas,
    ink,
    ready,
    start(x, y) {
      const id = nextId.current++;
      mine.current.push(id);
      setCount(mine.current.length);
      apply(['s', id, color, size, x, y]);
      return true;
    },
    more: (coords) => apply(['s', mine.current[mine.current.length - 1], color, size, ...coords]),
    drop: () => undo(),
  });

  const undo = () => {
    const id = mine.current.pop();
    if (id === undefined) return;
    setCount(mine.current.length);
    apply(['u', id]);
  };

  const clear = () => {
    mine.current = [];
    setCount(0);
    apply(['c']);
  };

  return (
    <div className={styles.easel}>
      <div className={`${styles.pad} ${styles.drawing}`}>
        <canvas ref={canvas} className={styles.canvas} {...pen.handlers} aria-label="Your drawing pad" />
        {!count && ready && <p className={styles.padHint}>Draw here with your finger</p>}
      </div>
      <Tools color={color} onColor={setColor} size={size} onSize={setSize} pen={pen} canvas={canvas} empty={!count} onUndo={undo} onClear={clear} />
    </div>
  );
}
