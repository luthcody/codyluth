'use client';

import React, { useEffect, useRef } from 'react';
import styles from './sketch.module.scss';
import { Ink, createInk } from './ink';
import { fetchDrawing, watchDrawing } from './live';

type Props = {
  /** The game it's drawn in. */
  code: string;
  /** Which drawing to show. Null shows an empty pad of drifting dots. */
  sheet: string | null;
  /** True while it is still being drawn. */
  live: boolean;
  /** The TV asks for new strokes more often than phones do. */
  quick?: boolean;
  /** Spelled out in dots over the drawing. */
  word?: string | null;
  /** Change this number to set off sparks in `cheerInk`. */
  cheer?: number;
  cheerInk?: number;
  /** Draws the whole thing again from nothing, for the gallery. */
  replay?: boolean;
  className?: string;
  children?: React.ReactNode;
};

/** A pad that shows someone else's drawing. */
export function Board({ code, sheet, live, quick = false, word = null, cheer = 0, cheerInk = 1, replay = false, className = '', children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ink = useRef<Ink | null>(null);
  const isLive = useRef(live);
  useEffect(() => {
    isLive.current = live;
  }, [live]);

  useEffect(() => {
    const made = createInk(canvas.current!);
    ink.current = made;
    return () => made.destroy();
  }, []);

  useEffect(() => {
    const pad = ink.current!;
    pad.reset();
    if (!sheet) return;
    if (!replay) return watchDrawing(code, sheet, pad, { quick, live: () => isLive.current });
    // The gallery: the whole drawing again, much faster than it was made.
    const controller = typeof AbortController === 'undefined' ? undefined : new AbortController();
    fetchDrawing(sheet, controller?.signal)
      .then((batches) => batches.forEach(([, ms, ops]) => pad.feed(Math.min(ms, 120), ops)))
      .catch(() => undefined);
    return () => controller?.abort();
  }, [code, sheet, quick, replay]);

  useEffect(() => {
    ink.current!.spell(word, cheerInk);
  }, [word, cheerInk]);

  useEffect(() => {
    if (cheer) ink.current!.celebrate(cheerInk);
  }, [cheer, cheerInk]);

  return (
    <div className={`${styles.pad} ${className}`}>
      <canvas ref={canvas} className={styles.canvas} aria-label={sheet ? 'The drawing' : undefined} role={sheet ? 'img' : undefined} />
      {children}
    </div>
  );
}
