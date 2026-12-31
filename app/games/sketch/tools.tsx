'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './tools.module.scss';
import { hexOf, inkFrom } from '../../../lib/games/ink';
import { INKS, SIZES } from './ink';
import type { usePen } from './pen';

const INK_NAMES = ['White', 'Green', 'Pink', 'Blue', 'Orange', 'Purple'];
/** Thinnest first, by their position in SIZES. */
const PENS = [
  { size: 3, name: 'Extra fine', dot: 3 },
  { size: 0, name: 'Fine', dot: 7 },
  { size: 1, name: 'Medium', dot: 13 },
  { size: 2, name: 'Fat', dot: 20 },
];

const HUES = ['Red', 'Orange', 'Amber', 'Yellow', 'Lime', 'Green', 'Teal', 'Sky blue', 'Blue', 'Purple', 'Pink'];
const DEGREES = [2, 24, 38, 52, 84, 135, 174, 200, 226, 270, 326];
const SHADES = [
  { name: 'very light', s: 90, l: 88 },
  { name: 'light', s: 90, l: 74 },
  { name: '', s: 92, l: 54 },
  { name: 'deep', s: 85, l: 38 },
  { name: 'dark', s: 75, l: 24 },
];

function hex(hue: number, saturation: number, lightness: number) {
  const [s, l] = [saturation / 100, lightness / 100];
  const part = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${part(0)}${part(8)}${part(4)}`;
}

type Swatch = { hex: string; name: string };

const PALETTE: Swatch[][] = [
  // White to black, then the colours people reach for that no pure hue gives: skin, hair, wood.
  [100, 86, 70, 54, 38, 22, 0].map((l, i): Swatch => ({ hex: hex(0, 0, l), name: ['White', 'Pale gray', 'Light gray', 'Gray', 'Dark gray', 'Charcoal', 'Black'][i] })).concat([
    { hex: '#f6d3b3', name: 'Peach' },
    { hex: '#d49a6a', name: 'Tan' },
    { hex: '#96592f', name: 'Brown' },
    { hex: '#5a3219', name: 'Dark brown' },
  ]),
  ...SHADES.map((shade) => DEGREES.map((degree, i) => ({ hex: hex(degree, shade.s, shade.l), name: shade.name ? `${HUES[i]}, ${shade.name}` : HUES[i] }))),
];

/** An ink number as a CSS colour, for the buttons. */
const cssOf = (ink: number) => hexOf(ink) || `var(--ink${ink})`;

type Props = {
  color: number;
  onColor(ink: number): void;
  size: number;
  onSize(size: number): void;
  pen: ReturnType<typeof usePen>;
  /** The pad, so touching it puts the colours away. */
  canvas: React.RefObject<HTMLCanvasElement | null>;
  empty: boolean;
  onUndo(): void;
  onClear(): void;
};

/** Everything under a drawing pad: colours, pen sizes, undo, clear and zoom. */
export function Tools({ color, onColor, size, onSize, pen, canvas, empty, onUndo, onClear }: Props) {
  const [mine, setMine] = useState(color >= INKS ? color : inkFrom(PALETTE[3][0].hex)); // the last colour picked from the palette
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 2500);
    // Drawing on means the answer is no.
    const pad = canvas.current;
    const no = () => setSure(false);
    pad?.addEventListener('pointerdown', no);
    return () => {
      clearTimeout(timer);
      pad?.removeEventListener('pointerdown', no);
    };
  }, [sure, canvas]);

  const own = color >= INKS;
  const take = (value: string) => {
    const ink = inkFrom(value);
    setMine(ink);
    onColor(ink);
  };

  return (
    <div className={styles.tools}>
      <div className={styles.colors} ref={box}>
        <div className={styles.inks} role="group" aria-label="Color">
          {INK_NAMES.map((name, i) => (
            <button
              key={name}
              type="button"
              aria-pressed={color === i}
              aria-label={name}
              className={`${styles.ink} ${color === i ? styles.chosen : ''}`}
              style={{ '--swatch': cssOf(i) } as React.CSSProperties}
              onClick={() => {
                onColor(i);
                setOpen(false);
              }}
            />
          ))}
          <button
            type="button"
            aria-pressed={own}
            aria-expanded={open}
            aria-label="More colors"
            className={`${styles.ink} ${styles.more} ${own ? styles.chosen : ''}`}
            style={{ '--swatch': cssOf(mine) } as React.CSSProperties}
            onClick={() => {
              onColor(mine);
              setOpen(!open);
            }}
          />
        </div>
        {open && (
          <div className={styles.palette} role="group" aria-label="More colors">
            <div className={styles.grid}>
              {PALETTE.flat().map((swatch) => (
                <button
                  key={swatch.name}
                  type="button"
                  title={swatch.name}
                  aria-label={swatch.name}
                  aria-pressed={color === inkFrom(swatch.hex)}
                  style={{ background: swatch.hex }}
                  onClick={() => {
                    take(swatch.hex);
                    setOpen(false);
                  }}
                />
              ))}
            </div>
            <label className={styles.any}>
              <input type="color" value={hexOf(mine) || '#ffffff'} onChange={(event) => take(event.target.value)} />
              Mix any color
            </label>
          </div>
        )}
      </div>

      <div className={styles.row}>
        <div className={styles.sizes} role="group" aria-label="Pen size">
          {PENS.map(({ size: value, name, dot }) => (
            <button key={value} type="button" aria-pressed={size === value} aria-label={name} className={size === value ? styles.chosen : undefined} onClick={() => onSize(value)}>
              <i style={{ width: dot, height: dot, background: cssOf(color) }} />
            </button>
          ))}
        </div>
        <button type="button" className={styles.tool} onClick={() => {
            pen.lift();
            onUndo();
          }}
          disabled={empty}>
          Undo
        </button>
        <button
          type="button"
          className={`${styles.tool} ${sure ? styles.danger : ''}`}
          onClick={() => {
            if (sure) {
              pen.lift();
              onClear();
            }
            setSure(!sure);
          }}
          disabled={empty}
        >
          {sure ? 'Wipe it?' : 'Clear'}
        </button>
      </div>

      <div className={styles.row}>
        <span className={styles.hint}>{pen.zoom > 1 ? 'Two fingers move the paper' : 'Pinch the paper to zoom in'}</span>
        {pen.zoom > 1 && (
          <button type="button" className={styles.tool} onClick={pen.showAll}>
            See it all
          </button>
        )}
        <button type="button" className={styles.tool} aria-label="Zoom out" onClick={() => pen.zoomBy(1 / 1.6)} disabled={pen.zoom <= 1}>
          −
        </button>
        <button type="button" className={styles.tool} aria-label="Zoom in" onClick={() => pen.zoomBy(1.6)} disabled={!pen.canZoomIn}>
          +
        </button>
      </div>
    </div>
  );
}

/** Kept in step with SIZES, so a pen that is added there isn't forgotten here. */
if (process.env.NODE_ENV !== 'production' && PENS.length !== SIZES.length) throw new Error('Every pen size needs a button');
