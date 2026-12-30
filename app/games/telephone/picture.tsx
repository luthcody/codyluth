'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './telephone.module.scss';
import { Op, createInk } from '../sketch/ink';

const URL = '/api/games/telephone/drawing';
const STEP_MS = 120;

// A finished drawing never changes, so each is fetched once per page.
const kept = new Map<string, Promise<Op[]>>();

export function fetchPicture(sheet: string): Promise<Op[]> {
  let found = kept.get(sheet);
  if (!found) {
    found = fetch(`${URL}?sheet=${sheet}`).then(async (response) => {
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()).ops as Op[];
    });
    kept.set(sheet, found);
    found.catch(() => kept.delete(sheet));
  }
  return found;
}

/** Sends a finished drawing. Returns true once the server has it. */
export async function sendPicture(code: string, pen: string, ops: Op[]) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, pen, ops }), keepalive: true });
      if (response.ok) return true;
      if (response.status < 500) return false;
    } catch {
      // No connection for a moment: try again.
    }
    await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
  }
  return false;
}

type Props = {
  sheet: string | null;
  /** Draws it stroke by stroke over about this long. Zero or nothing shows it at once. */
  replayMs?: number;
  className?: string;
  children?: React.ReactNode;
};

/** Shows a finished drawing, drawn again in front of you if asked. */
export function Picture({ sheet, replayMs = 0, className = '', children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [missing, setMissing] = useState<string | null>(null);

  useEffect(() => {
    const ink = createInk(canvas.current!);
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    if (sheet) {
      fetchPicture(sheet).then(
        (ops) => {
          if (stopped) return;
          if (!replayMs) return ops.forEach((op) => ink.draw(op));
          // Handed over a little at a time, so the pen moves at an even pace whatever the drawing's size.
          const points = ops.reduce((sum, op) => sum + (op.length - 4) / 2, 0);
          const perStep = Math.max(1, Math.ceil(points / (replayMs / STEP_MS)));
          let stroke = 0;
          let at = 4;
          timer = setInterval(() => {
            const batch: Op[] = [];
            for (let left = perStep; left > 0 && stroke < ops.length; ) {
              const op = ops[stroke];
              const take = Math.min(left, (op.length - at) / 2);
              batch.push([op[0], op[1], op[2], op[3], ...op.slice(at, at + take * 2)]);
              at += take * 2;
              left -= take;
              if (at >= op.length) {
                stroke += 1;
                at = 4;
              }
            }
            if (batch.length) ink.feed(STEP_MS, batch);
            if (stroke >= ops.length) clearInterval(timer);
          }, STEP_MS);
        },
        () => stopped || setMissing(sheet),
      );
    }
    return () => {
      stopped = true;
      clearInterval(timer);
      ink.destroy();
    };
  }, [sheet, replayMs]);

  return (
    <div className={`${styles.pad} ${className}`}>
      <canvas ref={canvas} className={styles.canvas} role="img" aria-label="A drawing" />
      {missing === sheet && sheet && <p className={styles.padHint}>This drawing got lost on the way</p>}
      {children}
    </div>
  );
}
