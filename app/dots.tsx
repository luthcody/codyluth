'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import styles from './dots.module.scss';
import { Field, Palette, createField } from './particle-field';

// Keep these in step with the dark and light colours in static/global.scss.
const DARK: Palette = { ground: '#0a0a0c', dot: '#f4f4f0', warm: '#c6ff3d', hot: '#ff3d8b' };
const LIGHT: Palette = { ground: '#f2eee4', dot: '#17152a', warm: '#2b25f5', hot: '#ff3b2f' };

// The word the dots spell while each page arrives. An empty list means the page says what to
// spell once it knows (a game's name, with the "text" event). Anything not listed is the 404 page.
const TITLES: Record<string, string[]> = {
  '/games': ['GAMES'],
  '/games/guess-who': ['GUESS', 'WHO'],
  '/games/photos': ['PHOTOS'],
  '/games/draw': ['DRAW'],
  '/games/play': [],
  '/games/join': [],
  '/tv': ['GAMES'],
  '/login': ['HELLO'],
  '/settings/games': ['SETTINGS'],
  '/containers': ['SERVER'],
};
const HOLD_MS = 1150; // how long the word stays before the dots drift into the background

type DotsState = {
  /** 'off' means this device can't draw the dots. */
  state: 'starting' | 'on' | 'off';
  shape: number;
  tapped: boolean;
  goTo: (index: number) => void;
};

const DotsContext = createContext<DotsState>({ state: 'starting', shape: 0, tapped: false, goTo: () => undefined });
export const useDots = () => useContext(DotsContext);

/** A CSS colour variable such as '--team-blue', read as #rrggbb. */
function colorOf(name: unknown) {
  if (typeof name !== 'string') return null;
  const value = name.startsWith('--') ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : name;
  return /^#[0-9a-f]{6}$/i.test(value) ? value : null;
}

/**
 * The dots behind every page. They stay on screen from page to page: on each change they
 * burst from where you tapped, spell the new page's name, then settle into the background.
 *
 * Any page can nudge them with a window event named "dots":
 *   { type: 'burst', x, y, strength }  push dots away from a point (strength 0 to 1)
 *   { type: 'tint', color }            drift toward a colour variable, or back with null
 *   { type: 'text', lines }            spell some words for a moment, such as a game's name
 */
export function Dots({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<Field | null>(null);
  const [state, setState] = useState<DotsState['state']>('starting');
  const [shape, setShape] = useState(0);
  const [tapped, setTapped] = useState(false);
  const home = pathname === '/';

  useEffect(() => {
    const light = window.matchMedia('(prefers-color-scheme: light)');
    const started = createField(canvas.current!, light.matches ? LIGHT : DARK, (index, byTap) => {
      setShape(index);
      if (byTap) setTapped(true);
    });
    field.current = started;
    setState(started ? 'on' : 'off');

    let textTimer: ReturnType<typeof setTimeout>;
    const onTheme = () => started?.setPalette(light.matches ? LIGHT : DARK);
    const onNudge = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      if (detail.type === 'burst') started?.burst(Number(detail.x) || 0, Number(detail.y) || 0, Number(detail.strength) || 0);
      if (detail.type === 'tint') started?.tint(colorOf(detail.color));
      if (detail.type === 'text' && Array.isArray(detail.lines) && started) {
        started.showText(detail.lines.map(String).slice(0, 5));
        clearTimeout(textTimer);
        textTimer = setTimeout(() => started.scatter(), HOLD_MS);
      }
    };
    light.addEventListener('change', onTheme);
    window.addEventListener('dots', onNudge);
    return () => {
      light.removeEventListener('change', onTheme);
      window.removeEventListener('dots', onNudge);
      clearTimeout(textTimer);
      started?.destroy();
    };
  }, []);

  // Only the path counts as a new page; the game changes its query string while it plays.
  useEffect(() => {
    const dots = field.current;
    if (!dots) return;
    dots.setTapToChange(home);
    dots.tint(null);
    if (home) return dots.goTo(0);
    const title = TITLES[pathname] || ['404'];
    if (!title.length) return dots.scatter();
    dots.showText(title);
    const timer = setTimeout(() => dots.scatter(), HOLD_MS);
    return () => clearTimeout(timer);
  }, [pathname, home, state]);

  const goTo = (index: number) => {
    setTapped(true);
    field.current?.goTo(index);
  };

  return (
    <DotsContext.Provider value={{ state, shape, tapped, goTo }}>
      <canvas
        ref={canvas}
        className={`${styles.canvas} ${home ? styles.play : ''} ${state === 'off' ? styles.off : ''}`}
        aria-hidden="true"
      />
      {children}
    </DotsContext.Provider>
  );
}

/** Holds a page back for a moment so the dots can introduce it. */
export function Arrive({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const { state } = useDots();
  return (
    <div key={pathname} className={pathname !== '/' && state !== 'off' ? styles.arrive : undefined}>
      {children}
    </div>
  );
}
