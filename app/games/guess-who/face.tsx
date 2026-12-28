import React, { useState } from 'react';
import { Person } from '../../../lib/games/types';
import styles from '../games.module.scss';

/** A square, cropped photo. Falls back to an initial if the photo is missing. */
export default function Face({ person }: { person: Person }) {
  const [missing, setMissing] = useState(false);
  const { x, y, zoom } = person.focus;
  const position = `${x}% ${y}%`;
  return (
    <span className={styles.face}>
      {missing ? (
        <span className={styles.initial}>{person.name.charAt(0)}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- private photo, already sized by the uploader
        <img
          src={`/api/games/people/${person.id}/photo`}
          alt=""
          draggable={false}
          onError={() => setMissing(true)}
          style={{ objectPosition: position, transformOrigin: position, transform: `scale(${zoom})` }}
        />
      )}
    </span>
  );
}
