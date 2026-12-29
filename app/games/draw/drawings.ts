// What the phone's drawing page and the TV's screensaver share: the list of drawings,
// their lines, and a plain way to paint one that isn't being drawn any more.

import type { Drawing } from '../../../lib/games/drawings';
import { INKS, SIZES, UNITS } from '../sketch/ink';

export type { Drawing };

/** One line of a drawing: [ink, size, x, y, x, y, ...], on a pad 1000 units across. */
export type Stroke = number[];

const kept = new Map<string, Promise<Stroke[]>>();

/** A drawing's lines. They never change, so each is only ever fetched once. */
export function loadStrokes(id: string): Promise<Stroke[]> {
  let asked = kept.get(id);
  if (!asked) {
    asked = fetch(`/api/games/drawings/${id}`).then(async (response) => {
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()).strokes as Stroke[];
    });
    kept.set(id, asked);
    // A failure isn't kept, so it can be tried again. Nor is more than a TV could ever show.
    asked.catch(() => kept.delete(id));
    if (kept.size > 150) kept.delete(kept.keys().next().value as string);
  }
  return asked;
}

/** Lets a drawing that was just made here be shown without fetching it back. */
export const keepStrokes = (id: string, strokes: Stroke[]) => kept.set(id, Promise.resolve(strokes));

/** How many points a drawing has. */
export const pointsIn = (strokes: Stroke[]) => strokes.reduce((sum, stroke) => sum + (stroke.length - 2) / 2, 0);

/** The six ink colours as this element sees them, which depends on dark or light. */
export function inkColors(element: Element) {
  const style = getComputedStyle(element);
  return Array.from({ length: INKS }, (_, i) => style.getPropertyValue(`--ink${i}`).trim() || '#fff');
}

/**
 * Paints a whole drawing onto a canvas in one go, in the same beaded look the pad has.
 * The canvas is sized to its box, or to `width` when the box can't be trusted (mid-animation). Costs nothing afterwards: no animation is left running.
 */
export function paint(canvas: HTMLCanvasElement, strokes: Stroke[], sharp = 2, width = 0) {
  const side = width || canvas.getBoundingClientRect().width || canvas.clientWidth || 300;
  const ratio = Math.min(sharp, window.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.max(2, Math.round(side * ratio));
  const g = canvas.getContext('2d');
  if (!g) return;
  const colors = inkColors(canvas);
  const k = canvas.width / UNITS;
  g.lineCap = g.lineJoin = 'round';
  for (const stroke of strokes) {
    const size = SIZES[stroke[1]] || SIZES[1];
    g.strokeStyle = g.fillStyle = colors[stroke[0]] || colors[0];
    // A soft line underneath...
    g.globalAlpha = 0.5;
    if (stroke.length === 4) {
      g.beginPath();
      g.arc(stroke[2] * k, stroke[3] * k, size * 0.4 * k, 0, Math.PI * 2);
      g.fill();
    } else {
      g.lineWidth = size * 0.8 * k;
      g.beginPath();
      g.moveTo(stroke[2] * k, stroke[3] * k);
      for (let i = 4; i < stroke.length; i += 2) g.lineTo(stroke[i] * k, stroke[i + 1] * k);
      g.stroke();
    }
    // ...and beads threaded along it.
    g.globalAlpha = 1;
    const gap = Math.max(size * 1.25, 5);
    const radius = Math.max(0.9, (size / 2) * k);
    const bead = (x: number, y: number) => {
      g.beginPath();
      g.arc(x * k, y * k, radius, 0, Math.PI * 2);
      g.fill();
    };
    bead(stroke[2], stroke[3]);
    let carry = 0;
    for (let i = 4; i < stroke.length; i += 2) {
      const [fromX, fromY, x, y] = [stroke[i - 2], stroke[i - 1], stroke[i], stroke[i + 1]];
      const length = Math.hypot(x - fromX, y - fromY);
      let along = gap - carry;
      for (; along <= length; along += gap) bead(fromX + ((x - fromX) * along) / length, fromY + ((y - fromY) * along) / length);
      carry = length - (along - gap);
    }
  }
}
