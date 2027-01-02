'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FAMILY } from '../../../lib/games/family';
import { Person, PoolPerson } from '../../../lib/games/types';
import games from '../games.module.scss';
import { api, showError } from '../guess-who/api';
import Face from '../guess-who/face';
import { checkFaces } from '../guess-who/live-faces';
import { useCropper } from '../photos/cropper';
import { useGroup } from './group';
import styles from './kit.module.scss';

/** Someone who uses this phone: a person from the group's photos, or a guest with just a name. */
export type Who = { person: Person } | { guest: string };

export const whoName = (who: Who) => ('person' in who ? who.person.name : who.guest);
export const whoKey = (who: Who) => ('person' in who ? `p:${who.person.id}` : `g:${who.guest}`);
/** What to send when this person joins a game. */
export const joinBody = (who: Who) => ('person' in who ? { personId: who.person.id } : { name: who.guest });

// Each group has other people in it, so a phone that is in two remembers who uses it in each.
const keyOf = (group: string) => `games:who:${group}`;
const OLD_KEY = 'games:who'; // from before there were groups, when everyone was in the first one
const CHANGED = 'games-who';

function read(group: string): Who[] {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(group)) || (group === FAMILY && localStorage.getItem(OLD_KEY)) || '[]');
    if (!Array.isArray(saved)) return [];
    // Whatever an older version of the site saved here must not be able to crash this one.
    return saved.flatMap((who): Who[] => {
      if (typeof who?.guest === 'string' && who.guest.trim()) return [{ guest: who.guest }];
      const person = who?.person;
      if (typeof person?.id !== 'string') return [];
      const focus = { x: Number(person.focus?.x ?? 50) || 0, y: Number(person.focus?.y ?? 50) || 0, zoom: Number(person.focus?.zoom) || 1 };
      return [{ person: { id: person.id, name: String(person.name || '?'), focus, version: Number(person.version) || 1 } }];
    });
  } catch {
    return [];
  }
}

function write(group: string, list: Who[]) {
  try {
    localStorage.setItem(keyOf(group), JSON.stringify(list));
  } catch {
    // Private browsing: they'll pick again next time.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * The people who use this phone in the group it's in. They pick themselves once, and it follows
 * them into every game. Null until it has been read, which can only happen in the browser.
 */
export function useWho() {
  const group = useGroup()?.id;
  const [who, setWho] = useState<Who[] | null>(null);
  useEffect(() => {
    if (!group) return;
    const load = () => setWho(read(group));
    load();
    window.addEventListener(CHANGED, load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener(CHANGED, load);
      window.removeEventListener('storage', load);
    };
  }, [group]);
  const save = useCallback((list: Who[]) => group && write(group, list), [group]);
  return [who, save] as const;
}

/** Keeps only the people who are still in the family photos, with their latest names and pictures. */
function current(who: Who[], people: Person[]) {
  return who.flatMap((one): Who[] => {
    if (!('person' in one)) return [one];
    const latest = people.find((p) => p.id === one.person.id);
    return latest ? [{ person: slim(latest) }] : [];
  });
}

/**
 * Checks this phone's people against the family photos once per page. Someone who has been
 * removed from the photos comes off the phone too, wherever they were removed from.
 */
function useCurrentWho() {
  const group = useGroup()?.id;
  const [who, setWho] = useWho();
  const checked = useRef(false);
  const hasPeople = !!who?.some((one) => 'person' in one);
  useEffect(() => {
    if (!group || !who || !hasPeople || checked.current) return;
    checked.current = true;
    api('/people').then(
      ({ people }: { people: Person[] }) => {
        const next = current(read(group), people);
        if (JSON.stringify(next) !== JSON.stringify(read(group))) setWho(next);
      },
      () => undefined, // not signed in, or offline: try again on the next page
    );
  }, [group, who, setWho, hasPeople]);
  return [who, setWho] as const;
}

/** Shows "Who's on this phone?" until someone has been picked, then its children. */
export function WhoGate({ children }: { children: React.ReactNode }) {
  const [who, setWho] = useCurrentWho();
  if (!who) return null;
  if (!who.length) return <WhoPicker who={who} onDone={setWho} />;
  return <>{children}</>;
}

/** A row of the phone's people, with a way to change them. */
export function WhoBar() {
  const [who, setWho] = useWho();
  const [changing, setChanging] = useState(false);
  if (!who) return null;
  if (changing)
    return (
      <WhoPicker
        who={who}
        onDone={(next) => {
          setWho(next);
          setChanging(false);
        }}
      />
    );
  return (
    <div className={styles.whoBar}>
      <span>On this phone</span>
      {who.map((one) => (
        <span key={whoKey(one)} className={styles.whoChip}>
          <WhoFace who={one} />
          {whoName(one)}
        </span>
      ))}
      <button className={games.textButton} onClick={() => setChanging(true)}>
        Change
      </button>
    </div>
  );
}

export function WhoFace({ who }: { who: Who }) {
  return (
    <span className={styles.playerFace} aria-hidden="true">
      {'person' in who ? <Face person={who.person} /> : <i>{Array.from(who.guest)[0]}</i>}
    </span>
  );
}

type Pool = { people: PoolPerson[]; cartoonsReady: boolean };

/**
 * "Who's on this phone?": tap yourself in the family photos, take a selfie if you aren't
 * there yet, or play as a guest. A shared phone can hold several people.
 */
export function WhoPicker({ who, onDone }: { who: Who[]; onDone: (who: Who[]) => void }) {
  const [pool, setPool] = useState<Pool | null>(null);
  const [picked, setPicked] = useState<Who[]>(who);
  const [mode, setMode] = useState<'pick' | 'selfie' | 'guest'>('pick');

  const load = useCallback(
    () =>
      api('/people').then((next: Pool) => {
        setPool(next);
        // Anyone removed from the family photos can't be tapped off, so they come off by themselves.
        setPicked((now) => current(now, next.people));
      }, showError),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  // Names and pictures may have changed since this phone last looked.
  const people = pool?.people || [];
  const has = (id: string) => picked.some((one) => 'person' in one && one.person.id === id);
  const toggle = (person: Person) =>
    setPicked((now) => (has(person.id) ? now.filter((one) => !('person' in one) || one.person.id !== person.id) : [...now, { person }]));

  const done = () => onDone(pool ? current(picked, people) : picked);

  if (mode === 'selfie')
    return (
      <Selfie
        cartoons={!!pool?.cartoonsReady}
        onCancel={() => setMode('pick')}
        onAdded={(person) => {
          // Into the list straight away, so they count as one of the family before it has been fetched again.
          setPool((now) => now && { ...now, people: [...now.people, { ...person, cartoon: 'waiting', hasOriginal: false }] });
          setPicked((now) => [...now, { person }]);
          setMode('pick');
          load();
        }}
      />
    );

  return (
    <div className={styles.who}>
      <h2 className={styles.whoTitle}>Who&apos;s on this phone?</h2>
      <p>Tap yourself. Sharing the phone? Tap everyone who is.</p>
      {!pool ? (
        <p>Loading...</p>
      ) : (
        <div className={styles.faces}>
          {people.map((person, i) => (
            <button
              key={person.id}
              className={has(person.id) ? styles.me : undefined}
              aria-pressed={has(person.id)}
              style={{ '--i': Math.min(i, 24) } as React.CSSProperties}
              onClick={() => toggle(person)}
            >
              <Face person={person} lazy />
              <span>{person.name}</span>
            </button>
          ))}
          <button className={styles.selfie} style={{ '--i': Math.min(people.length, 24) } as React.CSSProperties} onClick={() => setMode('selfie')}>
            <span className={styles.camera} aria-hidden="true" />
            <span>Not here? Take a selfie</span>
          </button>
        </div>
      )}

      {picked.some((one) => 'guest' in one) && (
        <p>
          Guests:{' '}
          {picked.map(
            (one) =>
              'guest' in one && (
                <button key={one.guest} className={styles.guestChip} onClick={() => setPicked((now) => now.filter((other) => other !== one))}>
                  {one.guest} &times;
                </button>
              ),
          )}
        </p>
      )}
      {mode === 'guest' ? (
        <GuestForm
          onAdd={(guest) => {
            setPicked((now) => (now.some((one) => 'guest' in one && one.guest === guest) ? now : [...now, { guest }]));
            setMode('pick');
          }}
        />
      ) : (
        <button className={games.textButton} onClick={() => setMode('guest')}>
          Just visiting? Play as a guest (guests aren&apos;t on the leaderboards)
        </button>
      )}

      <div className={styles.whoDone}>
        <button className={`${games.primary} ${picked.length ? games.ready : ''}`} disabled={!picked.length} onClick={done}>
          {picked.length > 1 ? `That's all ${picked.length} of us` : picked.length ? `I'm ${whoName(picked[0])}` : 'Tap yourself first'}
        </button>
      </div>
    </div>
  );
}

const slim = ({ id, name, focus, version }: Person): Person => ({ id, name, focus, version });

function GuestForm({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState('');
  return (
    <form
      className={`${games.inline} ${styles.guestForm}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onAdd(name.trim().slice(0, 20));
      }}
    >
      <input className={games.input} aria-label="Guest's name" placeholder="Your name" value={name} maxLength={20} autoFocus autoComplete="off" onChange={(event) => setName(event.target.value)} />
      <button className={games.secondary} disabled={!name.trim()}>
        Add guest
      </button>
    </form>
  );
}

/** Takes a photo with the phone's camera, asks for a name, and adds the person to the family photos. */
function Selfie({ cartoons, onAdded, onCancel }: { cartoons: boolean; onAdded: (person: Person) => void; onCancel: () => void }) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [cropper, crop] = useCropper();

  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);

  const choose = async (file?: File) => {
    if (!file) return;
    try {
      const cropped = await crop(file, { label: 'that photo' });
      if (!cropped) return;
      setPhoto(cropped.pictures[0]);
      setPreview(URL.createObjectURL(cropped.pictures[0]));
    } catch (error) {
      showError(error);
    }
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!photo || !name.trim()) return;
    setBusy(true);
    try {
      const { person } = await api(`/people?${new URLSearchParams({ name: name.trim() })}`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg' },
        body: photo,
      });
      // The cartoon is drawn in the background. Nobody waits for it: the photo is used until it's ready.
      if (cartoons) fetch(`/api/games/people/${person.id}/cartoon`, { method: 'POST', keepalive: true }).catch(() => undefined);
      checkFaces();
      onAdded(slim(person));
    } catch (error) {
      showError(error);
      setBusy(false);
    }
  };

  return (
    <form className={styles.who} onSubmit={add}>
      {cropper}
      <h2 className={styles.whoTitle}>Add yourself</h2>
      <p>Take a photo of your face. You&apos;ll join the photos and show up in the games{cartoons ? ', as a cartoon once it has been drawn' : ''}.</p>
      {/* capture="user" opens the front camera on a phone, and a file picker on a computer. */}
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="user"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ''; // so the same photo can be picked again
          choose(file);
        }}
      />
      <button type="button" className={`${styles.snap} ${preview ? styles.snapped : ''}`} onClick={() => input.current?.click()}>
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- a picture that only exists on this phone so far
          <img src={preview} alt="Your photo" />
        ) : (
          <span className={styles.camera} aria-hidden="true" />
        )}
        <span>{preview ? 'Take it again' : 'Open the camera'}</span>
      </button>
      <label htmlFor="selfie-name">Your name</label>
      <input id="selfie-name" className={games.input} value={name} maxLength={24} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      <div className={styles.whoDone}>
        <button className={games.primary} disabled={busy || !photo || !name.trim()}>
          {busy ? 'Adding...' : 'Add me'}
        </button>
        <button type="button" className={games.secondary} disabled={busy} onClick={onCancel}>
          Back
        </button>
      </div>
    </form>
  );
}
