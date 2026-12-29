import React, { useEffect, useState } from 'react';
import { Person } from '../../../lib/games/types';
import games from '../games.module.scss';
import styles from './face.module.scss';
import { useLiveFace } from './live-faces';

type Props = { person: Person; lazy?: boolean };

/**
 * A square, cropped photo. Falls back to an initial if the photo is missing. While a cartoon is being drawn
 * from it, it says so, and then changes to the cartoon by itself, wherever it's shown.
 */
export default function Face(props: Props) {
  return <Picture key={props.person.id} {...props} />;
}

const address = (id: string, version: number) => `/api/games/people/${id}/photo${version ? `?v=${version}` : ''}`;

function Picture({ person, lazy }: Props) {
  const live = useLiveFace(person.id);
  const latest = Math.max(person.version || 0, live?.version || 0);
  const [shown, setShown] = useState(latest);
  const [missing, setMissing] = useState(false);
  // A phone can hold a person saved by an older version of the site, without a focus.
  const { x, y, zoom } = person.focus || { x: 50, y: 50, zoom: 1 };
  const position = `${x}% ${y}%`;

  // Load a new picture before changing to it, so the face is never blank.
  useEffect(() => {
    if (latest === shown) return;
    const next = new Image();
    const show = (failed: boolean) => {
      setMissing(failed);
      setShown(latest);
    };
    next.onload = () => show(false);
    next.onerror = () => show(true);
    next.src = address(person.id, latest);
    return () => {
      next.onload = next.onerror = null;
    };
  }, [person.id, latest, shown]);

  const changing = latest !== shown && !!live?.finished;
  const drawing = !!live?.drawing || changing;
  return (
    <span className={`${games.face} ${drawing ? styles.drawing : ''}`}>
      {missing ? (
        <span className={games.initial}>{person.name.charAt(0)}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- private photo, already sized by the uploader
        <img
          src={address(person.id, shown)}
          loading={lazy ? 'lazy' : undefined}
          alt=""
          draggable={false}
          onError={() => setMissing(true)}
          style={{ objectPosition: position, transformOrigin: position, transform: `scale(${zoom})` }}
        />
      )}
      {drawing ? (
        <span className={styles.dots} aria-hidden="true" />
      ) : (
        live?.finished && <span className={styles.finished} aria-hidden="true" />
      )}
    </span>
  );
}
