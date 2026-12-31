'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './sketch.module.scss';
import { Ink, Op, createInk } from './ink';
import { useKeeper, useSaved } from './draft';
import { Sender, Unsent, createSender, fetchDrawing, stillUnsent } from './live';
import { usePen } from './pen';
import { Tools } from './tools';

/** The server has the drawing itself. The phone keeps only what hadn't got there yet. */
type Saved = { unsent: Unsent | null; color: number; size: number };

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
  const name = `sketch:${sheet}`;
  const saved = useSaved<Saved>(name);
  const [color, setColor] = useState(saved?.color ?? 0);
  const [size, setSize] = useState(saved?.size ?? 1);
  const pens = useRef({ color, size });
  const keeper = useKeeper(name, () => ({ unsent: sender.current ? sender.current.unsent() : saved?.unsent || null, ...pens.current }));
  useEffect(() => {
    pens.current = { color, size };
    keeper.current?.changed();
  }, [color, size, keeper]);
  const [count, setCount] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const made = createInk(canvas.current!);
    ink.current = made;
    let cancelled = false;
    // If the artist's phone reloads mid-turn, pick the drawing up where it was.
    // Drawing on without knowing what is there would lose the new lines, so this tries until it knows.
    const load = async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await fetchDrawing(sheet);
        } catch {
          if (cancelled) return [];
          await new Promise((resolve) => setTimeout(resolve, Math.min(2000, 300 * (attempt + 1))));
        }
      }
    };
    load()
      .then((batches) => {
        if (cancelled) return;
        const left = stillUnsent(saved?.unsent || null, batches.length ? batches[batches.length - 1][0] : 0);
        for (const ops of [...batches.map((batch) => batch[2]), left.batch?.ops || [], left.waiting]) {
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
        sender.current = createSender(code, key, left, () => keeper.current?.changed(), () => lost.current());
        setReady(true);
      });
    return () => {
      cancelled = true;
      sender.current?.stop();
      made.destroy();
    };
  }, [code, key, sheet, saved, keeper]);

  const apply = (op: Op) => {
    ink.current?.draw(op, true);
    sender.current?.push(op);
    keeper.current?.changed();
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
