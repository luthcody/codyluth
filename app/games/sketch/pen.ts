// Drawing with a finger, shared by every drawing pad. One finger draws. Two fingers zoom and
// move the paper, so small details can be drawn with a big finger.

import React, { useEffect, useRef, useState } from 'react';
import { Ink, UNITS } from './ink';
import { MAX_ZOOM, Spot, View, WHOLE, moved, unitsAt } from './view';

const MIN_MOVE = 4; // pad units: closer points than this add nothing
const STARTS_AFTER = 5; // CSS pixels a finger moves before it counts as drawing
const SECOND_THOUGHTS_MS = 350; // a line this young was really the start of a pinch

type Options = {
  canvas: React.RefObject<HTMLCanvasElement | null>;
  ink: React.RefObject<Ink | null>;
  /** False while nothing may be drawn. Looking around still works. */
  ready: boolean;
  /** A line starts here. Return false to refuse it. */
  start(x: number, y: number): boolean;
  /** The line goes on through these points: x, y, x, y, ... */
  more(coords: number[]): void;
  /** Take the line that just started away again. */
  drop(): void;
};

type Line = { pointer: number; touch: boolean; begun: boolean; at: number; clientX: number; clientY: number; x: number; y: number };

/** The dotted paper behind the canvas moves with the drawing. */
function movePaper(canvas: HTMLCanvasElement, view: View) {
  const paper = canvas.parentElement!;
  paper.style.backgroundSize = `${5 * view.zoom}% ${5 * view.zoom}%`;
  paper.style.backgroundPosition = `${(-view.x / UNITS) * canvas.clientWidth * view.zoom}px ${(-view.y / UNITS) * canvas.clientHeight * view.zoom}px`;
  paper.toggleAttribute('data-zoomed', view.zoom > 1);
}

export function usePen({ canvas, ink, ready, start, more, drop }: Options) {
  const view = useRef<View>(WHOLE);
  const line = useRef<Line | null>(null);
  const fingers = useRef(new Map<number, Spot>()); // on the screen, in CSS pixels
  const pinching = useRef(false);
  const [zoom, setZoom] = useState(1);

  const look = (next: View) => {
    view.current = next;
    ink.current?.look(next);
    movePaper(canvas.current!, next);
    setZoom(next.zoom);
  };

  const spot = (point: { clientX: number; clientY: number }): Spot => {
    const box = canvas.current!.getBoundingClientRect();
    return { x: (point.clientX - box.left) / box.width, y: (point.clientY - box.top) / box.height };
  };

  const begin = (now: Line) => {
    ({ x: now.x, y: now.y } = unitsAt(view.current, spot(now)));
    now.begun = start(now.x, now.y);
    if (!now.begun) line.current = null;
    return now.begun;
  };

  const down = (event: React.PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const touch = event.pointerType === 'touch';
    if (line.current && !line.current.touch && touch) return; // a hand resting next to a stylus
    event.preventDefault();
    canvas.current!.setPointerCapture?.(event.pointerId);
    if (event.isPrimary) {
      // The first finger down: forget any whose end was never reported.
      fingers.current.clear();
      pinching.current = false;
      line.current = null;
    }
    if (touch) fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.current.size > 1) {
      const now = line.current;
      if (now?.begun && performance.now() - now.at < SECOND_THOUGHTS_MS) drop();
      line.current = null;
      pinching.current = true;
      return;
    }
    if (!ready) return;
    line.current = { pointer: event.pointerId, touch, begun: false, at: performance.now(), clientX: event.clientX, clientY: event.clientY, x: 0, y: 0 };
    // A finger might be the first of two, so its line waits until it moves or lifts.
    if (!touch) begin(line.current);
  };

  const pinch = (event: React.PointerEvent) => {
    const pair = () => {
      const [one, two] = [...fingers.current.values()];
      return { middle: spot({ clientX: (one.x + two.x) / 2, clientY: (one.y + two.y) / 2 }), apart: Math.max(20, Math.hypot(one.x - two.x, one.y - two.y)) };
    };
    const two = fingers.current.size > 1;
    const before = two && pair();
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (!before) return;
    const after = pair();
    look(moved(view.current, after.apart / before.apart, before.middle, after.middle));
  };

  const move = (event: React.PointerEvent) => {
    if (pinching.current) {
      if (fingers.current.has(event.pointerId)) pinch(event);
      return;
    }
    const now = line.current;
    if (!now || now.pointer !== event.pointerId || !ready) return;
    if (!now.begun && (Math.hypot(event.clientX - now.clientX, event.clientY - now.clientY) < STARTS_AFTER || !begin(now))) return;
    // Phones report finger positions in bunches; taking them all keeps fast curves round.
    const native = event.nativeEvent as PointerEvent;
    const samples = native.getCoalescedEvents?.() || [];
    const nearest = Math.max(2, MIN_MOVE / view.current.zoom);
    const coords: number[] = [];
    for (const sample of samples.length ? samples : [native]) {
      const { x, y } = unitsAt(view.current, spot(sample));
      if (Math.hypot(x - now.x, y - now.y) < nearest) continue;
      coords.push(x, y);
      now.x = x;
      now.y = y;
    }
    if (coords.length) more(coords);
  };

  const up = (event: React.PointerEvent) => {
    fingers.current.delete(event.pointerId);
    if (pinching.current) {
      // The finger that stays down a moment longer mustn't leave a mark.
      if (!fingers.current.size) {
        pinching.current = false;
        if (view.current.zoom < 1.08) look(WHOLE);
      }
      return;
    }
    const now = line.current;
    if (now?.pointer !== event.pointerId) return;
    if (!now.begun && ready && event.type === 'pointerup') begin(now); // a tap is a dot
    line.current = null;
  };

  // With a mouse or trackpad: pinch, or Ctrl and the wheel, zooms. The wheel alone moves the paper once zoomed in.
  const wheel = (event: WheelEvent) => {
    if (!event.ctrlKey && view.current.zoom === 1) return;
    event.preventDefault();
    const at = spot(event);
    if (event.ctrlKey) return look(moved(view.current, Math.exp(-event.deltaY / 120), at));
    const box = canvas.current!;
    look(moved(view.current, 1, at, { x: at.x - event.deltaX / box.clientWidth, y: at.y - event.deltaY / box.clientHeight }));
  };
  const onWheel = useRef(wheel);
  useEffect(() => {
    onWheel.current = wheel;
  });
  useEffect(() => {
    const box = canvas.current!;
    const listener = (event: WheelEvent) => onWheel.current(event);
    box.addEventListener('wheel', listener, { passive: false });
    return () => box.removeEventListener('wheel', listener);
  }, [canvas]);

  return {
    /** For the canvas. */
    handlers: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up },
    zoom,
    /** Ends the line being drawn, if any. */
    lift() {
      line.current = null;
    },
    canZoomIn: zoom < MAX_ZOOM,
    zoomBy(by: number) {
      line.current = null;
      const next = moved(view.current, by, { x: 0.5, y: 0.5 });
      look(next.zoom < 1.08 ? WHOLE : next);
    },
    showAll() {
      line.current = null;
      look(WHOLE);
    },
  };
}
