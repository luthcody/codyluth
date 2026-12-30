// Which part of the pad a screen is looking at while someone is zoomed in.

import { UNITS } from './ink';

/** `zoom` 1 shows the whole pad. `x` and `y` are the pad units at the top left corner. */
export type View = { zoom: number; x: number; y: number };

export const WHOLE: View = { zoom: 1, x: 0, y: 0 };
export const MAX_ZOOM = 5;

/** A place on the screen, from 0 to 1 across the pad. */
export type Spot = { x: number; y: number };

/** The view after what was under `from` has been dragged to `to`, and zoomed `by` times around there. */
export function moved(view: View, by: number, from: Spot, to: Spot = from): View {
  const zoom = Math.max(1, Math.min(MAX_ZOOM, view.zoom * by));
  const edge = UNITS - UNITS / zoom;
  const place = (start: number, was: number, is: number) => Math.max(0, Math.min(edge, start + (was * UNITS) / view.zoom - (is * UNITS) / zoom));
  return { zoom, x: place(view.x, from.x, to.x), y: place(view.y, from.y, to.y) };
}

/** Where on the pad a place on the screen is, in whole pad units. */
export function unitsAt(view: View, spot: Spot): Spot {
  const place = (start: number, at: number) => Math.max(0, Math.min(UNITS, Math.round(start + (at * UNITS) / view.zoom)));
  return { x: place(view.x, spot.x), y: place(view.y, spot.y) };
}
