'use client';

import React from 'react';
import styles from './homepage.module.scss';
import { useDots } from './dots';
import { SHAPE_NAMES } from './particle-field';

/** The homepage is the dots themselves (see dots.tsx); this adds the controls on top. */
export default function Homepage() {
  const { state, shape, tapped, goTo } = useDots();

  return (
    <div data-home>
      {/* Without the dots, the name is shown as plain type. */}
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
              <button key={name} className={styles.dot} aria-label={name} aria-pressed={i === shape} onClick={() => goTo(i)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
