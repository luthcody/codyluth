import React, { useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import type { AnyPerson } from '../../../lib/games/people';
import type { GroupView } from '../../../lib/games/sessions';
import games from '../../games/games.module.scss';
import { api } from '../../games/guess-who/api';
import kit from '../../games/kit/kit.module.scss';
import styles from './games.module.scss';
import type { Ask } from './panel';

/** Picks people from the other groups to put in this one too. Only the owner can see across groups. */
export default function CopyPeople({ group, names, busy, ask, onClose }: { group: GroupView; names: Record<string, string>; busy: boolean; ask: Ask; onClose: () => void }) {
  const { getToken } = useAuth();
  const [everyone, setEveryone] = useState<AnyPerson[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    (async () => {
      try {
        setEveryone((await api('/owner/people', { headers: { Authorization: `Bearer ${await getToken()}` } })).people);
      } catch (error: any) {
        setProblem(error.message);
      }
    })();
  }, [getToken]);

  if (!everyone) return <p role="status">{problem || 'Loading...'}</p>;

  const here = new Set(everyone.filter((person) => person.group === group.id).map((person) => person.same));
  // Someone in two other groups is only offered once.
  const offered = new Map<string, AnyPerson>();
  for (const person of everyone) if (!here.has(person.same) && !offered.has(person.same)) offered.set(person.same, person);
  const from = Object.keys(names).filter((id) => [...offered.values()].some((person) => person.group === id));
  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id]));

  return (
    <div className={styles.copy}>
      <h3>Who else is in {group.name}?</h3>
      <p>They keep their cartoon, and stay in their other group too. After that, each group has its own name, picture and scores for them.</p>
      {!from.length && <p>Everyone from your other groups is already here.</p>}
      {from.map((id) => (
        <div key={id}>
          <h4>From {names[id]}</h4>
          <div className={kit.faces}>
            {[...offered.values()]
              .filter((person) => person.group === id)
              .map((person, i) => (
                <button
                  key={person.id}
                  className={picked.includes(person.id) ? kit.me : undefined}
                  aria-pressed={picked.includes(person.id)}
                  style={{ '--i': Math.min(i, 24) } as React.CSSProperties}
                  onClick={() => toggle(person.id)}
                >
                  <OwnerFace person={person} />
                  <span>{person.name}</span>
                </button>
              ))}
          </div>
        </div>
      ))}
      <div className={games.inline}>
        {from.length > 0 && (
          <button className={games.primary} disabled={busy || !picked.length} onClick={async () => (await ask({ type: 'copy', people: picked })) && onClose()}>
            {picked.length ? `Add ${picked.length} to ${group.name}` : 'Tap someone first'}
          </button>
        )}
        <button className={games.secondary} disabled={busy} onClick={onClose}>
          {from.length ? 'Cancel' : 'Close'}
        </button>
      </div>
    </div>
  );
}

/** A face from any group. This device may be in another one, so the picture is asked for as the owner. */
function OwnerFace({ person }: { person: AnyPerson }) {
  const { getToken } = useAuth();
  const [src, setSrc] = useState('');
  useEffect(() => {
    let url = '';
    let stopped = false;
    (async () => {
      try {
        const response = await fetch(`/api/games/owner/people?photo=${person.id}`, { headers: { Authorization: `Bearer ${await getToken()}` } });
        if (!response.ok) return;
        const picture = await response.blob();
        if (!stopped) setSrc((url = URL.createObjectURL(picture)));
      } catch {
        // Their initial will do.
      }
    })();
    return () => {
      stopped = true;
      URL.revokeObjectURL(url);
    };
  }, [person.id, getToken]);
  const { x, y, zoom } = person.focus;
  const position = `${x}% ${y}%`;
  return (
    <span className={games.face}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private photo, fetched with the owner's sign-in
        <img src={src} alt="" draggable={false} style={{ objectPosition: position, transformOrigin: position, transform: `scale(${zoom})` }} />
      ) : (
        <span className={games.initial}>{person.name.charAt(0)}</span>
      )}
    </span>
  );
}
