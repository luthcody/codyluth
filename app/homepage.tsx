'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './homepage.module.scss';
import { Field, Palette, SHAPE_NAMES, createField } from './particle-field';

// Keep these in step with the dark and light colours in static/global.scss.
const DARK: Palette = { ground: '#0a0a0c', dot: '#f4f4f0', warm: '#c6ff3d', hot: '#ff3d8b' };
const LIGHT: Palette = { ground: '#f2eee4', dot: '#17152a', warm: '#2b25f5', hot: '#ff3b2f' };

export default function Homepage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<Field | null>(null);
  const [shape, setShape] = useState(0);
  const [tapped, setTapped] = useState(false);
  // 'off' means this device can't draw the picture, so the name is shown as plain type.
  const [state, setState] = useState<'starting' | 'on' | 'off'>('starting');

  useEffect(() => {
    const light = window.matchMedia('(prefers-color-scheme: light)');
    const started = createField(canvas.current!, light.matches ? LIGHT : DARK, (index, byTap) => {
      setShape(index);
      if (byTap) setTapped(true);
    });
    field.current = started;
    setState(started ? 'on' : 'off');
    const onTheme = () => started?.setPalette(light.matches ? LIGHT : DARK);
    light.addEventListener('change', onTheme);
    return () => {
      light.removeEventListener('change', onTheme);
      started?.destroy();
    };
  }, []);

  return (
    <div className={styles.stage} data-home>
      <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
      <h1 className={state === 'off' ? styles.plainName : 'visually-hidden'}>
        Cody
        <br />
        Luth
      </h1>
      {state === 'on' && (
        <div className={styles.controls}>
          <p className={`${styles.hint} ${tapped ? styles.hintGone : ''}`}>Drag to stir. Tap to change shape.</p>
          <div className={styles.dots} role="group" aria-label="Shape">
            {SHAPE_NAMES.map((name, i) => (
              <button
                key={name}
                className={styles.dot}
                aria-label={name}
                aria-pressed={i === shape}
                onClick={() => field.current?.goTo(i)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
