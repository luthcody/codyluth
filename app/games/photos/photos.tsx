'use client';

import React, { DragEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Focus, PoolPerson, UNNAMED } from '../../../lib/games/types';
import games from '../games.module.scss';
import { api, sendJson, showError } from '../guess-who/api';
import { burst, waveCards } from '../guess-who/effects';
import Face from '../guess-who/face';
import { tellFaces } from '../guess-who/live-faces';
import FamilyCode from '../guess-who/family-code';
import { ConfirmButton } from '../kit/master';
import { useCropper } from './cropper';
import styles from './photos.module.scss';
import { fetchLink, linksIn, nameFromFile, shrink } from './pictures';

const REFRESH_MS = 8000; // several people can be adding photos at once
const DRAW_AT_ONCE = 2;
const BUSY_WAIT_MS = 20 * 1000;
const MAX_BUSY_WAITS = 6;

type Pool = { people: PoolPerson[]; cartoonsReady: boolean; max: number };

export default function PhotosPage() {
  const [session, setSession] = useState<{ configured: boolean; signedIn: boolean } | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    api('/session').then(setSession, (error) => setFailed(error.message));
  }, []);

  let content: React.ReactNode;
  if (failed) content = <p>{failed}</p>;
  else if (!session) content = <p>Loading...</p>;
  else if (!session.configured) content = <p>The family games aren&apos;t switched on yet.</p>;
  else if (!session.signedIn) return <div className={games.page}><FamilyCode onDone={() => setSession({ configured: true, signedIn: true })} /></div>;
  else content = <Photos />;

  return (
    <div className={games.page}>
      <h1 className={`${games.title} ${styles.title}`}>Family photos</h1>
      {content}
    </div>
  );
}

/** Keeps the list of people, and draws cartoons for whoever still needs one. */
function usePool() {
  const [pool, setPool] = useState<Pool | null>(null);
  const [paused, setPaused] = useState(''); // why drawing has stopped, if it has
  const changes = useRef(0); // a refresh that began before a change would undo it
  const drawing = useRef(new Set<string>());
  const waits = useRef(0);
  const [turn, setTurn] = useState(0); // goes up when there may be room to draw another

  const change = useCallback((update: (people: PoolPerson[]) => PoolPerson[]) => {
    changes.current++;
    setPool((now) => now && { ...now, people: update(now.people) });
  }, []);
  const put = useCallback(
    (person: PoolPerson) => change((people) => people.map((p) => (p.id === person.id ? person : p))),
    [change]
  );

  const refresh = useCallback(async () => {
    const before = changes.current;
    const latest: Pool = await api('/people');
    if (before === changes.current) setPool(latest);
  }, []);

  useEffect(() => {
    refresh().catch(showError);
    const timer = setInterval(() => {
      if (!document.hidden) refresh().catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const draw = useCallback(
    async (id: string) => {
      if (drawing.current.has(id)) return;
      drawing.current.add(id);
      change((people) => people.map((p) => (p.id === id ? { ...p, cartoon: 'working' } : p)));
      let status: PoolPerson['cartoon'] = 'failed';
      try {
        const { person } = await api(`/people/${id}/cartoon`, { method: 'POST' });
        waits.current = 0;
        setPaused('');
        put(person);
        return;
      } catch (error: any) {
        if (error.status === 409) status = 'working';
        else if (error.status === 503 || error.status === 429) {
          status = 'waiting';
          if (error.status === 429 && waits.current++ < MAX_BUSY_WAITS) {
            setPaused(error.message);
            setTimeout(() => setPaused(''), BUSY_WAIT_MS);
          } else setPaused(error.message);
        } else if (error.status === 0) status = 'working'; // lost touch, but the server may still finish it
        else if (error.status !== 404) showError(error);
        change((people) => people.map((p) => (p.id === id ? { ...p, cartoon: status } : p)));
      } finally {
        drawing.current.delete(id);
        setTurn((n) => n + 1);
      }
    },
    [change, put]
  );

  useEffect(() => {
    if (!pool?.cartoonsReady || paused) return;
    const free = DRAW_AT_ONCE - drawing.current.size;
    if (free <= 0) return;
    pool.people
      .filter((p) => p.cartoon === 'waiting' && !drawing.current.has(p.id))
      .slice(0, free)
      .forEach((p) => draw(p.id));
  }, [pool, paused, turn, draw]);

  useEffect(() => {
    if (!pool) return;
    const drawingNow = (p: PoolPerson) => p.cartoon === 'working' || (p.cartoon === 'waiting' && pool.cartoonsReady && !paused);
    tellFaces(pool.people.map((p) => ({ id: p.id, version: p.version, drawing: drawingNow(p) })));
  }, [pool, paused]);

  return { pool, paused, change, put, draw };
}

function Photos() {
  const { pool, paused, change, put, draw } = usePool();
  const [progress, setProgress] = useState('');
  const [cropper, crop] = useCropper();
  const [editing, setEditing] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [alreadyCartoons, setAlreadyCartoons] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  const board = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLDivElement>(null);

  const upload = async (body: Blob, name: string) => {
    const query = new URLSearchParams({ name, ...(alreadyCartoons && { cartoon: 'done' }) });
    const { person } = await api(`/people?${query}`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body,
    });
    // A refresh may have brought them in already.
    change((people) => (people.some((p) => p.id === person.id) ? people : [...people, person]));
  };

  /** Has each picture cropped in turn, and adds them meanwhile. Returns how many people were added. */
  const add = async (pictures: { label: string; name: string; load: () => Promise<Blob> }[]) => {
    if (progress || !pictures.length) return 0;
    let added = 0;
    let wholeFromNow = false;
    let uploads = Promise.resolve();
    for (let i = 0; i < pictures.length; i++) {
      const { label, name, load } = pictures[i];
      setProgress(pictures.length > 1 ? `Adding ${i + 1} of ${pictures.length}...` : 'Adding...');
      try {
        const picture = await load();
        let people: Blob[];
        if (wholeFromNow) people = [await shrink(picture, label)];
        else {
          const cropped = await crop(picture, { label, several: true, after: pictures.length - i - 1 });
          if (!cropped) continue;
          people = cropped.pictures;
          wholeFromNow = cropped.restWhole;
        }
        for (const body of people) {
          uploads = uploads
            .then(() => upload(body, people.length > 1 ? '' : name)) // a file's name can't be everyone's
            .then(() => {
              added++;
            })
            .catch((error) => {
              showError(error);
            });
        }
      } catch (error) {
        showError(error);
      }
    }
    await uploads;
    setProgress('');
    if (added) waveCards(board.current);
    return added;
  };

  const addFiles = (files: File[]) =>
    add(files.map((file) => ({ label: file.name, name: nameFromFile(file.name), load: async () => file })));
  const addLinks = (links: string[]) =>
    add(links.map((url) => ({ label: 'that picture', name: '', load: () => fetchLink(url) })));

  // Pasting a copied picture or link anywhere on the page adds it.
  const paste = useRef<((event: ClipboardEvent) => void) | null>(null);
  useEffect(() => {
    paste.current = (event) => {
      if ((event.target as HTMLElement).closest?.('input, textarea')) return;
      const files = Array.from(event.clipboardData?.files || []).filter((file) => file.type.startsWith('image/'));
      if (files.length) addFiles(files.map((file) => new File([file], 'photo')));
      else addLinks(linksIn(event.clipboardData?.getData('text') || ''));
    };
  });
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => paste.current?.(event);
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const save = async (id: string, changes: { name?: string; focus?: Focus }) => {
    try {
      put((await api(`/people/${id}`, sendJson('PATCH', changes))).person);
      return true;
    } catch (error) {
      showError(error);
      return false;
    }
  };

  const keepPhoto = async (id: string) => {
    try {
      put((await api(`/people/${id}/cartoon`, { method: 'DELETE' })).person);
    } catch (error) {
      showError(error);
    }
  };

  const remove = async (person: PoolPerson) => {
    try {
      await api(`/people/${person.id}`, { method: 'DELETE' });
      change((people) => people.filter((p) => p.id !== person.id));
      setEditing(null);
    } catch (error) {
      showError(error);
    }
  };

  if (!pool) return <p>Loading...</p>;
  const { people, cartoonsReady, max } = pool;
  const selected = people.find((p) => p.id === editing);
  const unnamed = people.filter((p) => p.name === UNNAMED);
  const toName = unnamed.find((p) => !skipped.includes(p.id));
  const waiting = people.filter((p) => p.cartoon === 'waiting').length;
  const working = people.filter((p) => p.cartoon === 'working').length;

  return (
    <div>
      {cropper}
      <p className={games.narrow}>One pool of faces for every game. Add as many people as you like. If a photo has several people in it, you can cut each one out.</p>

      <section
        className={`${styles.adder} ${dragging ? styles.dragging : ''}`}
        onDragOver={(event: DragEvent) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event: DragEvent<HTMLElement>) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={(event: DragEvent) => {
          event.preventDefault();
          setDragging(false);
          const files = Array.from(event.dataTransfer.files);
          if (files.length) addFiles(files);
          else addLinks(linksIn(event.dataTransfer.getData('text/uri-list')));
        }}
      >
        <label className={`${games.primary} ${styles.choose} ${progress ? games.disabled : ''}`}>
          {progress || 'Choose photos'}
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={!!progress}
            className="visually-hidden"
            onChange={(event) => {
              const files = Array.from(event.target.files || []);
              event.target.value = '';
              addFiles(files);
            }}
          />
        </label>
        <form
          className={`${games.inline} ${styles.link}`}
          onSubmit={async (event: FormEvent) => {
            event.preventDefault();
            const typed = link.trim().split(/\s+/).filter(Boolean);
            if (await addLinks(typed)) setLink('');
          }}
        >
          <input
            className={games.input}
            aria-label="Link to a photo"
            placeholder="or paste a link to one"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={link}
            onChange={(event) => setLink(event.target.value)}
          />
          <button className={games.secondary} disabled={!!progress || !link.trim()}>
            Add link
          </button>
        </form>
        <label className={styles.already}>
          <input type="checkbox" checked={alreadyCartoons} onChange={(event) => setAlreadyCartoons(event.target.checked)} />
          These are already cartoons
        </label>
        <p className={games.hint}>
          {cartoonsReady
            ? 'Each photo is sent to OpenAI, which redraws it as a cartoon to match the others.'
            : "Cartoons aren't switched on yet. Photos you add now can become cartoons later."}
        </p>
      </section>

      {toName && (
        <Namer
          person={toName}
          left={unnamed.length}
          onName={(name) => save(toName.id, { name })}
          onSkip={() => setSkipped([...skipped, toName.id])}
        />
      )}

      <div className={styles.count} aria-live="polite">
        <strong>
          {people.length} {people.length === 1 ? 'person' : 'people'}
        </strong>
        {people.length >= max && <span>That&apos;s the most the pool can hold.</span>}
        {working > 0 && (
          <span className={styles.drawingNote}>
            <i aria-hidden="true" /> Drawing {working}
            {waiting > 0 && `, ${waiting} to go`}
          </span>
        )}
        {cartoonsReady && paused && <span>{paused}</span>}
        {!cartoonsReady && waiting > 0 && <span>{waiting} waiting to become cartoons</span>}
        <Link href="/games" className={styles.back}>
          Back to the games
        </Link>
      </div>

      <div ref={editor} className={styles.anchor}>
        {selected && (
          <Editor
            key={selected.id}
            person={selected}
            cartoonsReady={cartoonsReady}
            onSave={async (changes) => {
              if (await save(selected.id, changes)) setEditing(null);
            }}
            onDraw={() => draw(selected.id)}
            onKeepPhoto={() => keepPhoto(selected.id)}
            onRemove={() => remove(selected)}
            onCancel={() => setEditing(null)}
          />
        )}
      </div>

      <div className={games.board} ref={board}>
        {people.map((person) => (
          <Card
            key={person.id}
            person={person}
            selected={person.id === editing}
            onPick={() => {
              setEditing(person.id);
              requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** Asks who is in each new photo, one at a time, so the keyboard can stay open throughout. */
function Namer(props: {
  person: PoolPerson;
  left: number;
  onName: (name: string) => Promise<boolean>;
  onSkip: () => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { id } = props.person;

  // The box is reused for the next person, because a phone's keyboard closes when its box is replaced.
  useEffect(() => {
    setName('');
    setBusy(false);
    input.current?.focus({ preventScroll: true });
  }, [id]);

  return (
    <form
      className={styles.namer}
      onSubmit={async (event) => {
        event.preventDefault();
        if (!name.trim() || busy) return;
        setBusy(true);
        if (!(await props.onName(name))) setBusy(false);
      }}
    >
      <Face person={props.person} />
      <div>
        <h2>Who&apos;s this?</h2>
        <div className={games.inline}>
          <input
            ref={input}
            className={games.input}
            aria-label="Their name"
            placeholder="Name"
            value={name}
            maxLength={24}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint={props.left > 1 ? 'next' : 'done'}
            onChange={(event) => setName(event.target.value)}
          />
          <button className={games.primary} disabled={!name.trim() || busy}>
            {props.left > 1 ? 'Next' : 'Save'}
          </button>
        </div>
        <button type="button" className={games.textButton} onClick={props.onSkip}>
          Skip for now
        </button>
        {props.left > 1 && <span className={styles.left}>{props.left} to name</span>}
      </div>
    </form>
  );
}

const LABELS: Partial<Record<PoolPerson['cartoon'], string>> = { working: 'Drawing', failed: 'Try again' };

function Card({ person, selected, onPick }: { person: PoolPerson; selected: boolean; onPick: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const drawnFrom = useRef(person);
  const [revealed, setRevealed] = useState(false);

  // The finished cartoon turns over like a card, with a pop.
  useEffect(() => {
    const before = drawnFrom.current;
    drawnFrom.current = person;
    if (person.cartoon !== 'done' || before.version === person.version) return;
    setRevealed(true);
    const box = button.current!.getBoundingClientRect();
    if (box.bottom > 0 && box.top < window.innerHeight) {
      burst(box.left + box.width / 2, box.top + box.height / 2, ['--accent', '--hot', '--team-blue'], 18);
    }
  }, [person]);

  const label = LABELS[person.cartoon];
  return (
    <button
      ref={button}
      className={`${games.photoCard} ${selected ? games.selected : ''} ${revealed ? styles.revealed : ''}`}
      onClick={onPick}
      onAnimationEnd={() => setRevealed(false)}
      aria-label={`Edit ${person.name}${label ? ` (${label.toLowerCase()})` : ''}`}
    >
      <span className={styles.picture}>
        <Face person={person} lazy />
        {label && <span className={`${styles.badge} ${person.cartoon === 'failed' ? styles.failed : ''}`}>{label}</span>}
      </span>
      <span className={games.name}>{person.name === UNNAMED ? 'Add a name' : person.name}</span>
    </button>
  );
}

function Editor(props: {
  person: PoolPerson;
  cartoonsReady: boolean;
  onSave: (changes: { name: string; focus: Focus }) => void;
  onDraw: () => void;
  onKeepPhoto: () => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const { person } = props;
  const [name, setName] = useState(person.name === UNNAMED ? '' : person.name);
  const [focus, setFocus] = useState(person.focus);
  const isCartoon = person.cartoon === 'done';

  const slider = (key: keyof Focus, label: string, min: number, max: number, step: number) => (
    <label className={games.slider}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={focus[key]}
        onChange={(event) => setFocus({ ...focus, [key]: Number(event.target.value) })}
      />
    </label>
  );

  return (
    <form
      className={games.editor}
      onSubmit={(event) => {
        event.preventDefault();
        props.onSave({ name, focus });
      }}
    >
      <span className={styles.picture}>
        <Face person={{ ...person, focus }} />
      </span>
      <div>
        <input
          className={games.input}
          aria-label="Name"
          placeholder="Name"
          value={name}
          maxLength={24}
          onChange={(event) => setName(event.target.value)}
        />
        {slider('zoom', 'Zoom', 1, 4, 0.05)}
        {slider('x', 'Left / right', 0, 100, 1)}
        {slider('y', 'Up / down', 0, 100, 1)}
        {props.cartoonsReady && person.cartoon !== 'working' && (
          <div className={`${games.inline} ${styles.redraw}`}>
            <button type="button" className={games.secondary} onClick={props.onDraw}>
              {isCartoon && person.hasOriginal ? 'Draw it again' : 'Make it a cartoon'}
            </button>
            {isCartoon && person.hasOriginal && (
              <button type="button" className={games.secondary} onClick={props.onKeepPhoto}>
                Use the photo
              </button>
            )}
          </div>
        )}
        <div className={games.inline}>
          <button className={games.primary} disabled={!name.trim()}>
            Save
          </button>
          <button type="button" className={games.secondary} onClick={props.onCancel}>
            Cancel
          </button>
          <ConfirmButton
            className={games.textButton}
            question={`Remove ${person.name} and their photo from every game?`}
            yes="Remove"
            onConfirm={props.onRemove}
          >
            Remove
          </ConfirmButton>
        </div>
      </div>
    </form>
  );
}
